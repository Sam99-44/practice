import express from "express";
import mongoose from "mongoose";
import cors from "cors";
import dotenv from "dotenv";
import passport from "passport";
import { Strategy as GoogleStrategy } from "passport-google-oauth20";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import multer from "multer";
import { fileURLToPath } from "url";
import rateLimit from "express-rate-limit";
import {
  parse as parseMathExpression,
  simplify as simplifyMathExpression,
  evaluate as evaluateMathExpression,
} from "mathjs";
import Decimal from "decimal.js";

import Quiz from "./models/Quiz.js";
import User from "./models/User.js";
import Result from "./models/Result.js";
import Payment from "./models/Payment.js";

import accessRoutes from "./routes/access.js";
import opportunitiesRoutes from "./routes/opportunities.js";
import paymentRoutes from "./routes/payments.js";
import enrollmentRoutes from "./routes/enrollments.js";
import { addDays } from "./utils/access.js";
import employeesRoutes from "./routes/employees.js";
import tutorRoutes from "./routes/tutors.js";
import supportRoutes from "./routes/support.js";
import requestQuoteRoutes from "./routes/requestQuote.js";
import Employee from "./models/Employee.js";
import tasksRoutes from "./routes/tasks.js";
import createInternalReviewRoutes from "./routes/internalReviews.js";
import createDynamicPracticeRoutes from "./routes/dynamicPractice.js";
import { registerQuizDownloads } from "./routes/quizDownloads.js";

import helmet from "helmet";
import mongoSanitize from "express-mongo-sanitize";

dotenv.config();
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID;
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET;

const MICROSOFT_CLIENT_ID = String(process.env.MICROSOFT_CLIENT_ID || "").trim();
const MICROSOFT_CLIENT_SECRET = String(process.env.MICROSOFT_CLIENT_SECRET || "").trim();
const MICROSOFT_CALLBACK_URL = String(
  process.env.MICROSOFT_CALLBACK_URL ||
  "https://api.practiceonline.co.za/api/auth/microsoft/callback"
).trim();
const MICROSOFT_AUTHORITY = "https://login.microsoftonline.com/common";

const app = express();
const trustProxyHops = (process.env.TRUST_PROXY_HOPS || "").trim();
if (trustProxyHops !== "" && !/^(0|[1-9][0-9]?)$/.test(trustProxyHops)) {
  throw new Error("TRUST_PROXY_HOPS must be a non-negative integer from 0 to 99");
}
app.set("trust proxy", trustProxyHops === "" ? (process.env.RENDER === "true" ? 1 : false) : Number(trustProxyHops));
app.use(passport.initialize());

async function generateUniqueGoogleUsername(email, displayName = "") {
  const emailBase = String(email || "")
    .split("@")[0]
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, ".")
    .replace(/^\.+|\.+$/g, "");

  const nameBase = String(displayName || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ".")
    .replace(/^\.+|\.+$/g, "");

  const base = (emailBase || nameBase || "learner").slice(0, 60);

  let candidate = base;
  let counter = 1;

  while (await User.exists({ username: candidate })) {
    counter += 1;
    candidate = `${base}.${counter}`;
  }

  return candidate;
}


/* ------------------ OAUTH EXISTING ACCOUNT MATCHING ------------------ */
/*
 * Google and Microsoft must reuse an existing Practice Online account when
 * the verified OAuth email matches the email already registered on the site.
 *
 * This prevents:
 * - a second learner record
 * - a second learner number
 * - duplicate onboarding
 * - asking for Grade/Curriculum/Cellphone again
 * - a second "New Registration" notification for an existing complete account
 */
function normalizeOAuthEmail(value) {
  return String(value || "").trim().toLowerCase();
}

function escapeRegexLiteral(value) {
  return String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const categoryValues = ["learner", "teacher", "school", "organization"];
function isNonLearnerCategory(user) {
  return ["teacher", "school", "organization"].includes(user?.userCategory);
}
function canBrowseGrades(user) {
  return isNonLearnerCategory(user) && user.onboardingCompleted === true && user.emailVerified === true && ["learner", "practice"].includes(user.accountType);
}
function isLearnerLikeAccount(user) {
  const role = String(user?.role || "").trim().toLowerCase();
  const accountType = String(user?.accountType || "").trim().toLowerCase();

  return (
    role === "learner" ||
    accountType === "learner" ||
    accountType === "practice"
  );
}

function hasCompleteLearnerOnboardingProfile(user) {
  if (isNonLearnerCategory(user)) return user.onboardingCompleted === true && /^\+[1-9][0-9]{6,14}$/.test(String(user.cellphone || ""));
  if (!isLearnerLikeAccount(user)) return true;

  const validGrade =
    Number.isInteger(Number(user?.grade)) &&
    Number(user?.grade) >= 8 &&
    Number(user?.grade) <= 12;

  const validCurriculum = ["CAPS", "IEB"].includes(
    String(user?.curriculum || "").trim().toUpperCase()
  );

  const validCellphone = /^\+[1-9][0-9]{6,14}$/.test(
    String(user?.cellphone || "").replace(/\s+/g, "")
  );

  return validGrade && validCurriculum && validCellphone;
}

async function findExistingUserByOAuthEmail(rawEmail) {
  const email = normalizeOAuthEmail(rawEmail);
  if (!email || !isValidEmail(email)) return null;

  // Normal/current records.
  let user = await User.findOne({ email });
  if (user) return user;

  /*
   * Fallback for older records that may have stored capital letters in the
   * email address. This still matches the same address only.
   */
  const exactEmailPattern = new RegExp(
    `^${escapeRegexLiteral(email)}$`,
    "i"
  );

  return User.findOne({ email: exactEmailPattern });
}

async function prepareExistingOAuthUser(user) {
  if (!user) return null;

  let changed = false;

  // Signing in with Google/Microsoft verifies control of this email address.
  if (user.emailVerified !== true) {
    user.emailVerified = true;
    changed = true;
  }

  if (isLearnerLikeAccount(user)) {
    const profileComplete = hasCompleteLearnerOnboardingProfile(user);

    /*
     * Existing complete learner:
     * go straight through as a login, even if an older record was left with
     * onboardingCompleted:false.
     */
    if (profileComplete && user.onboardingCompleted !== true) {
      user.onboardingCompleted = true;
      changed = true;
    }

    /*
     * Existing genuinely incomplete learner:
     * keep onboarding available so only the missing setup must be completed.
     */
    if (!profileComplete && user.onboardingCompleted !== false) {
      user.onboardingCompleted = false;
      changed = true;
    }
  }

  if (changed) {
    await user.save();
  }

  queueCategoryWelcome(user);
  return user;
}

passport.use(
  new GoogleStrategy(
    {
      clientID: GOOGLE_CLIENT_ID,
      clientSecret: GOOGLE_CLIENT_SECRET,
      callbackURL: "https://api.practiceonline.co.za/api/auth/google/callback",
    },
    async (accessToken, refreshToken, profile, done) => {
      try {
        const email = profile.emails?.[0]?.value?.toLowerCase();

        if (!email) {
          return done(new Error("Google account has no email"), null);
        }

        let user = await findExistingUserByOAuthEmail(email);

        /*
         * If this email is already registered on Practice Online, this is a
         * LOGIN to the existing account — not a new registration.
         */
        if (user) {
          user = await prepareExistingOAuthUser(user);
        }

        if (!user) {
          // Only a genuinely new email reaches this branch.
          const learnerNumber = undefined;
          const googleUsername = await generateUniqueGoogleUsername(
            email,
            profile.displayName || ""
          );

          const givenName =
            profile.name?.givenName ||
            String(profile.displayName || "").trim().split(/\s+/)[0] ||
            "";

          const familyName =
            profile.name?.familyName ||
            String(profile.displayName || "")
              .trim()
              .split(/\s+/)
              .slice(1)
              .join(" ");

          /*
           * Google creates a temporary, verified learner account first.
           * Grade, curriculum and cellphone are collected immediately after
           * sign-in by register.html?googleSetup=1.
           */
          user = await User.create({
            firstName: givenName,
            surname: familyName,
            fullName: profile.displayName || email.split("@")[0],
            username: googleUsername,
            email,
            emailVerified: true,
            role: "learner",
            accountType: "learner",
            onboardingCompleted: false,
            learnerNumber,
            studentNumber: null,
            profilePhoto: profile.photos?.[0]?.value || "",
            cellphone: "",
            grade: null,
            curriculum: "",
            trialActive: true,
            trialStartDate: new Date(),
            trialEndDate: addDays(new Date(), 7),
          });

          /*
           * Do NOT send the registration email yet.
           * This is only the temporary Google OAuth account. Grade,
           * curriculum, cellphone and referral information are collected
           * during onboarding. The completed registration notification is
           * sent after /api/profile/me successfully finishes onboarding.
           */
        }

        return done(null, user);
      } catch (err) {
        console.error("Google OAuth user creation error:", err);
        return done(err, null);
      }
    }
  )
);

/* ---------- SECURITY ---------- */
app.use(helmet());
app.use((req, res, next) => {
  if (req.method === "POST" && req.path === "/api/payfast/itn") {
    console.info("PayFast ITN received");
    res.on("finish", () => console.info("PayFast ITN HTTP status:", res.statusCode));
  }
  next();
});
app.use(mongoSanitize());

const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    message: "Too many requests. Please try again later."
  }
});

app.use(globalLimiter);

/* ---------- BODY PARSER ---------- */
app.use(express.json({verify:(req,res,buf)=>{if(/^(?:\/api\/paystack\/(?:webhook|live-webhook))\/?$/i.test(req.path))req.poPaystackRaw=Buffer.from(buf);}}));
app.use(express.urlencoded({ extended: false }));

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const uploadsRoot = path.join(__dirname, "uploads");
const profileUploadDir = path.join(uploadsRoot, "profile");
fs.mkdirSync(profileUploadDir, { recursive: true });

// Only profile images are public. Historical payment proofs must not be served.
app.use("/uploads/profile", express.static(profileUploadDir));

/* ------------------ BREVO ------------------ */
const BREVO_API_KEY = (process.env.BREVO_API_KEY || "").trim();
const BREVO_SENDER_EMAIL = (process.env.BREVO_SENDER_EMAIL || "").trim();
const BREVO_SENDER_NAME = (process.env.BREVO_SENDER_NAME || "Practice Online").trim();
const SUPPORT_NOTIFICATION_EMAIL = (
  process.env.SUPPORT_NOTIFICATION_EMAIL ||
  "contactsupport@practiceonline.info"
).trim();

function escapeEmailHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function formatEmailDate(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleString("en-ZA", {
    timeZone: "Africa/Johannesburg",
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function assessmentContentTypeLabel(value) {
  return {
    quiz: "Quiz",
    activity: "Activity",
    homework: "Homework",
    assignment: "Assignment",
    test: "Test",
    exam: "Exam",
    gradeChallenge: "Grade Challenge",
    weeklyChallenge: "Challenge of the Week",
  }[normalizeAssessmentContentType(value)] || "Assessment";
}

function calculateAssessmentTotalMarks(quiz) {
  const questions = Array.isArray(quiz?.questions) ? quiz.questions : [];
  return questions.reduce((total, question) => {
    if (String(question?.type || "").toLowerCase() === "note") return total;
    const points = Number(question?.points || 0);
    return total + (Number.isFinite(points) ? points : 0);
  }, 0);
}

function howDidYouHearAboutUsLabel(user) {
  const value = String(user?.howDidYouHearAboutUs || "").trim().toLowerCase();

  const labels = {
    tiktok: "TikTok",
    facebook: "Facebook",
    referral: "Referral",
    family_friends: "Family or Friends",
    google_search: "Google Search",
    whatsapp: "WhatsApp",
    school_teacher: "School or Teacher",
    other: "Other",
  };

  if (!value) return "Not provided";

  const baseLabel = labels[value] || value;

  if (value === "other") {
    const detail = String(user?.howDidYouHearAboutUsOther || "").trim();
    return detail ? `Other — ${detail}` : "Other";
  }

  return baseLabel;
}

async function sendNewRegistrationNotification(user, source = "Registration form") {
  if (!user || !SUPPORT_NOTIFICATION_EMAIL) return;

  const registeredAt = formatEmailDate(user.createdAt || new Date());
  const gradeText = user.grade ? `Grade ${user.grade}` : "Not applicable";
  const learnerNumber =
    user.learnerNumber || user.studentNumber || "Not assigned";
  const heardAboutUs = howDidYouHearAboutUsLabel(user);
  const countryCode = String(user.country || "").trim().toUpperCase();
  let countryName = countryCode || "Not provided";
  if (/^[A-Z]{2}$/.test(countryCode)) {
    try {
      countryName = new Intl.DisplayNames(["en"], { type: "region" }).of(countryCode) || countryCode;
    } catch { /* Keep the stored country code if name resolution is unavailable. */ }
  }
  const isLearnerCategory = String(user.userCategory || "learner").toLowerCase() === "learner";
  const schoolName = String(user.schoolName || "").trim() || "Not provided";

  await sendEmail({
    to: SUPPORT_NOTIFICATION_EMAIL,
    subject: `New registration: ${user.fullName || user.username || user.email}`,
    text: [
      "New Practice Online Registration",
      `Full Name: ${user.fullName || ""}`,
      `Username: ${user.username || ""}`,
      `Email: ${user.email || ""}`,
      `Account Type: ${user.accountType || ""}`,
      `User Category: ${user.userCategory || "learner"}`,
      `Country: ${countryName}`,
      ...(isLearnerCategory ? [`School Name: ${schoolName}`] : []),
      `Grade: ${gradeText}`,
      `Curriculum: ${user.curriculum || "Not provided"}`,
      `Learner / Practice Number: ${learnerNumber}`,
      `Cellphone: ${user.cellphone || "Not provided"}`,
      `How did you hear about us?: ${heardAboutUs}`,
      `Source: ${source}`,
      `Registered: ${registeredAt}`,
    ].join("\n"),
    html: `
      <div style="font-family:Inter,Arial,sans-serif;line-height:1.65;color:#111827;">
        <h2 style="color:#1b1648;">New Practice Online Registration</h2>
        <p><strong>Full Name:</strong> ${escapeEmailHtml(user.fullName || "")}</p>
        <p><strong>Username:</strong> ${escapeEmailHtml(user.username || "")}</p>
        <p><strong>Email:</strong> ${escapeEmailHtml(user.email || "")}</p>
        <p><strong>Account Type:</strong> ${escapeEmailHtml(user.accountType || "")}</p>
        <p><strong>User Category:</strong> ${escapeEmailHtml(user.userCategory || "learner")}</p>
        <p><strong>Country:</strong> ${escapeEmailHtml(countryName)}</p>
        ${isLearnerCategory ? `<p><strong>School Name:</strong> ${escapeEmailHtml(schoolName)}</p>` : ""}
        <p><strong>Grade:</strong> ${escapeEmailHtml(gradeText)}</p>
        <p><strong>Curriculum:</strong> ${escapeEmailHtml(user.curriculum || "Not provided")}</p>
        <p><strong>Learner / Practice Number:</strong> ${escapeEmailHtml(learnerNumber)}</p>
        <p><strong>Cellphone:</strong> ${escapeEmailHtml(user.cellphone || "Not provided")}</p>
        <p><strong>How did you hear about us?</strong> ${escapeEmailHtml(heardAboutUs)}</p>
        <p><strong>Source:</strong> ${escapeEmailHtml(source)}</p>
        <p><strong>Registered:</strong> ${escapeEmailHtml(registeredAt)}</p>
      </div>
    `,
  });
}

// Shared, email-client-friendly layout for transactional and announcement emails.
function buildPracticeEmailHtml(subject, html, text) {
  const heading = String(subject || "Practice Online").replace(/^Practice (?:\[Online\]|Online)\s*[|—-]\s*/i, "").trim();
  const plain = escapeEmailHtml(text || "").split(/\r?\n\s*\r?\n/).filter(Boolean)
    .map(block => '<p style="margin:0 0 16px;line-height:1.65;overflow-wrap:anywhere;word-break:break-word">' + block.replace(/\r?\n/g, '<br>') + '</p>').join("");
  const content = html || ('<h1 style="font-size:22px;line-height:1.35;font-weight:700;margin:0 0 22px;color:#19163f">' + escapeEmailHtml(heading) + '</h1>' + plain);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Practice Online</title></head>
<body style="margin:0;padding:0;background:#f4f5f7;color:#172033;font-family:Arial,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f5f7"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border:1px solid #e2e5eb">
<tr><td style="background:#19163f;color:#ffffff;padding:22px 26px;font-size:22px;font-weight:bold">Practice Online</td></tr>
<tr><td style="padding:26px;font-size:15px;line-height:1.65;color:#172033;overflow-wrap:anywhere;word-break:break-word">${content}</td></tr>
<tr><td style="border-top:1px solid #e2e5eb;padding:20px 26px;font-size:13px;line-height:1.6;color:#535c69"><strong style="color:#19163f">Practice Online</strong><br>Learn with understanding.<br><a style="color:#19163f" href="https://www.practiceonline.co.za">practiceonline.co.za</a><br>Support: <a style="color:#19163f" href="mailto:contactsupport@practiceonline.info">contactsupport@practiceonline.info</a></td></tr>
</table></td></tr></table></body></html>`;
}

async function sendEmail({ to, subject, html, text }) {
  if (!BREVO_API_KEY) throw new Error("Missing BREVO_API_KEY on server");
  if (!BREVO_SENDER_EMAIL) throw new Error("Missing BREVO_SENDER_EMAIL on server");
  if (!to) throw new Error("Recipient email is required");

  const payload = {
    sender: {
      email: BREVO_SENDER_EMAIL,
      name: BREVO_SENDER_NAME,
    },
    to: [{ email: String(to).trim() }],
    subject: String(subject || "").trim(),
    htmlContent: buildPracticeEmailHtml(subject, html, text),
    textContent: text || undefined,
  };

  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      accept: "application/json",
      "api-key": BREVO_API_KEY,
      "content-type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    console.error("Brevo send failed:", data);
    throw new Error(typeof data === "string" ? data : JSON.stringify(data));
  }

  return data;
}

async function sendCategoryWelcome(user) {
  if (!user?.emailVerified || !user.onboardingCompleted) return;
  if (!isNonLearnerCategory(user)) return;
  const claimed = await User.findOneAndUpdate({_id:user._id, categoryWelcomeClaimedAt:null}, {$set:{categoryWelcomeClaimedAt:new Date()}}, {new:true});
  if (!claimed) return;
  const name = claimed.fullName || claimed.username || "there";
  const intro = "Thank you for joining our platform. We are committed to making Mathematics easier to understand through regular practice, structured questions and detailed step-by-step solutions.";
  const benefits = ["Explore Mathematics quizzes from Grade 8 to Grade 12.","Access Foundation and Advanced questions.","Explore exam-style assessments (Premium access may be required).","Discover our GRAFCA Method for solving mathematical problems.","Access educational resources that support teaching and learning."];
  const closing = "We look forward to working with you to improve Mathematics education and help more learners reach their full potential.";
  try {
    await sendEmail({to:claimed.email,subject:"Welcome to Practice Online",text:[`Dear ${name},`,"Welcome to Practice Online!",intro,...benefits,closing,"Get started: https://www.practiceonline.co.za","Kind regards,","The Practice Online Team","Learn with understanding."].join("\n\n"),html:`<div style="font-family:Inter,Arial,sans-serif;line-height:1.6;color:#111827"><p>Dear ${escapeEmailHtml(name)},</p><h2 style="color:#1b1648">Welcome to Practice Online!</h2><p>${intro}</p><p>With your account, you can:</p><ul>${benefits.map(b=>`<li>${b}</li>`).join("")}</ul><p>${closing}</p><p><a href="https://www.practiceonline.co.za">Get started</a></p><p>Kind regards,<br><strong>The Practice Online Team</strong><br>Learn with understanding.</p></div>`});
  } catch(error) { await User.updateOne({_id:claimed._id,categoryWelcomeClaimedAt:claimed.categoryWelcomeClaimedAt},{$set:{categoryWelcomeClaimedAt:null}}); throw error; }
}
function queueCategoryWelcome(user) { sendCategoryWelcome(user).catch(error=>console.error("Category welcome failed:",error.message)); }

async function sendBulkEmail({ recipients, subject, html, text }) {
  if (!BREVO_API_KEY) throw new Error("Missing BREVO_API_KEY on server");
  if (!BREVO_SENDER_EMAIL) throw new Error("Missing BREVO_SENDER_EMAIL on server");
  if (!Array.isArray(recipients) || recipients.length === 0) return;

  const cleanRecipients = recipients
    .map((email) => String(email || "").trim())
    .filter(Boolean)
    .map((email) => ({ email }));

  if (!cleanRecipients.length) return;

  const payload = {
    sender: {
      email: BREVO_SENDER_EMAIL,
      name: BREVO_SENDER_NAME,
    },
    to: cleanRecipients,
    subject: String(subject || "").trim(),
    htmlContent: buildPracticeEmailHtml(subject, html, text),
    textContent: text || undefined,
  };

  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      accept: "application/json",
      "api-key": BREVO_API_KEY,
      "content-type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    console.error("Brevo bulk send failed:", data);
    throw new Error(typeof data === "string" ? data : JSON.stringify(data));
  }

  return data;
}


/* ------------------ UNATTEMPTED QUIZ REMINDER EMAILS ------------------ */
function unattemptedQuizReminderLink(quizId) {
  return "https://practiceonline.co.za/login.html?next=" + encodeURIComponent(`attempt.html?quizId=${String(quizId || "")}`);
}

function quizIsCurrentlyAvailableForReminder(quiz, now = new Date()) {
  if (!quiz || quiz.isFrozen === true || quiz.isPublished !== true) return false;
  if (normalizeAssessmentContentType(quiz.contentType) !== "quiz") return false;
  if (quiz.publishAt && new Date(quiz.publishAt) > now) return false;
  if (quiz.availableFrom && new Date(quiz.availableFrom) > now) return false;
  if (quiz.availableUntil && new Date(quiz.availableUntil) < now) return false;
  return true;
}

async function sendUnattemptedQuizReminderEmails() {
  const now = new Date();

  const learners = await User.find({
    role: "learner",
    accountType: { $in: ["learner", "practice"] },
    emailVerified: true,
    email: { $exists: true, $ne: "" },
    grade: { $gte: 8, $lte: 12 },
  })
    .select("_id email firstName fullName username grade")
    .lean();

  let emailsSent = 0;
  let learnersWithOutstandingQuizzes = 0;

  for (const learner of learners) {
    const learnerGrade = Number(learner.grade);
    if (!Number.isInteger(learnerGrade)) continue;

    const quizzes = await Quiz.find({
      grade: learnerGrade,
      isPublished: true,
      isFrozen: { $ne: true },
      contentType: { $in: ["quiz", "Quiz", "quizzes", "Quizzes"] },
      $and: [
        { $or: [{ publishAt: null }, { publishAt: { $exists: false } }, { publishAt: { $lte: now } }] },
        { $or: [{ availableFrom: null }, { availableFrom: { $exists: false } }, { availableFrom: { $lte: now } }] },
        { $or: [{ availableUntil: null }, { availableUntil: { $exists: false } }, { availableUntil: { $gte: now } }] },
      ],
    })
      .select("_id topic contentType isPublished isFrozen publishAt availableFrom availableUntil")
      .sort({ topic: 1, createdAt: 1 })
      .lean();

    const available = quizzes.filter((quiz) =>
      quizIsCurrentlyAvailableForReminder(quiz, now)
    );
    if (!available.length) continue;

    const attemptedIds = await Result.distinct("quizId", {
      userId: learner._id,
      quizId: { $in: available.map((quiz) => quiz._id) },
      isAdminAttempt: { $ne: true },
    });

    const attemptedSet = new Set(attemptedIds.map(String));
    const topicGroups = new Map();

    for (const quiz of available) {
      const topic = String(quiz.topic || "General").trim() || "General";
      const key = topic.toLowerCase();

      if (!topicGroups.has(key)) {
        topicGroups.set(key, { topic, attempted: 0, unattempted: 0 });
      }

      const group = topicGroups.get(key);

      if (attemptedSet.has(String(quiz._id))) {
        group.attempted += 1;
      } else {
        group.unattempted += 1;
      }
    }

    const topicSummary = [...topicGroups.values()]
      .sort((a, b) => a.topic.localeCompare(b.topic));

    const totalAttempted = topicSummary.reduce(
      (sum, group) => sum + group.attempted,
      0
    );

    const totalUnattempted = topicSummary.reduce(
      (sum, group) => sum + group.unattempted,
      0
    );

    // No reminder at all once every currently available quiz is attempted.
    if (totalUnattempted === 0) continue;

    learnersWithOutstandingQuizzes += 1;

    const displayName =
      String(learner.firstName || "").trim() ||
      String(learner.fullName || "").trim().split(/\s+/)[0] ||
      String(learner.username || "").trim() ||
      "Learner";

    const rows = topicSummary
      .map((group) => `
        <tr>
          <td style="padding:10px;border-bottom:1px solid #e5e7eb;">
            <strong>${escapeEmailHtml(group.topic)}</strong>
          </td>
          <td style="padding:10px;border-bottom:1px solid #e5e7eb;text-align:center;">
            ${group.attempted}
          </td>
          <td style="padding:10px;border-bottom:1px solid #e5e7eb;text-align:center;">
            ${group.unattempted}
          </td>
        </tr>
      `)
      .join("");

    const dashboardLink = "https://practiceonline.co.za/learning-content.html";

    const html = `
      <div style="font-family:Inter,Arial,sans-serif;line-height:1.6;color:#111827;">
        <h2 style="margin:0 0 12px;color:#1b1648;">Quiz progress reminder</h2>
        <p>Hi ${escapeEmailHtml(displayName)},</p>
        <p>
          Here is a quick summary of your available Practice Online quizzes.
          You still have <strong>${totalUnattempted}</strong>
          ${totalUnattempted === 1 ? "quiz" : "quizzes"} to attempt.
        </p>

        <p>
          Keep practising whenever you can. Completing these quizzes can help you
          strengthen the topics you are learning, spot areas that still need a
          little more practice, and prepare with more confidence for your next
          assessment. Every quiz you complete is another opportunity to improve.
        </p>

        <table style="border-collapse:collapse;width:100%;max-width:620px;margin:16px 0;">
          <thead>
            <tr style="background:#f8fafc;text-align:left;">
              <th style="padding:10px;border-bottom:2px solid #c9a227;">Topic</th>
              <th style="padding:10px;border-bottom:2px solid #c9a227;text-align:center;">Attempted</th>
              <th style="padding:10px;border-bottom:2px solid #c9a227;text-align:center;">Not attempted</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
          <tfoot>
            <tr>
              <td style="padding:10px;font-weight:700;">Total</td>
              <td style="padding:10px;text-align:center;font-weight:700;">${totalAttempted}</td>
              <td style="padding:10px;text-align:center;font-weight:700;">${totalUnattempted}</td>
            </tr>
          </tfoot>
        </table>

        <p style="margin:18px 0;">
          <a href="${dashboardLink}"
             style="display:inline-block;padding:10px 16px;background:#1b1648;color:#fff;text-decoration:none;border-radius:5px;font-weight:700;">
            View my quizzes
          </a>
        </p>

        <p>Once all your available quizzes have been attempted, you will stop receiving these reminder emails.</p>

        <p style="margin-top:22px;">
          Kind Regards,<br>
          <strong>Practice Online Team</strong>
        </p>
      </div>
    `;

    const plainTopicSummary = topicSummary
      .map((group) =>
        `${group.topic}: ${group.attempted} attempted, ${group.unattempted} not attempted`
      )
      .join("\n");

    const plainText = [
      `Hi ${displayName},`,
      "",
      `You still have ${totalUnattempted} ${totalUnattempted === 1 ? "quiz" : "quizzes"} to attempt on Practice Online.`,
      "",
      "Keep practising whenever you can. Completing these quizzes can help you strengthen the topics you are learning, identify areas that need more practice, and prepare with more confidence for your next assessment. Every quiz you complete is another opportunity to improve.",
      "",
      plainTopicSummary,
      "",
      `Total attempted: ${totalAttempted}`,
      `Total not attempted: ${totalUnattempted}`,
      "",
      "View your quizzes:",
      dashboardLink,
      "",
      "Once all your available quizzes have been attempted, you will stop receiving these reminder emails.",
      "",
      "Kind Regards,",
      "Practice Online Team",
    ].join("\n");

    try {
      await sendEmail({
        to: learner.email,
        subject:
          totalUnattempted === 1
            ? "Reminder: 1 quiz still to attempt"
            : `Reminder: ${totalUnattempted} quizzes still to attempt`,
        html,
        text: plainText,
      });

      emailsSent += 1;
    } catch (error) {
      console.error(
        "Unattempted quiz reminder failed for learner:",
        String(learner._id),
        error.message
      );
    }
  }

  return {
    learnerCount: learners.length,
    learnersWithOutstandingQuizzes,
    emailsSent,
  };
}

async function initializeUnattemptedQuizReminderScheduler() {
  const now = new Date();
  const desiredNextRun = nextQuizReminderAt10Sast(now, true);

  const existing = await QuizReminderJobState.findById(QUIZ_REMINDER_JOB_ID).lean();

  if (!existing) {
    await QuizReminderJobState.create({
      _id: QUIZ_REMINDER_JOB_ID,
      nextRunAt: desiredNextRun,
      lastRunAt: null,
      lockedUntil: null,
      lastSentCount: 0,
      lastLearnerCount: 0,
      lastError: "",
    });
    return;
  }

  const existingNext = existing.nextRunAt ? new Date(existing.nextRunAt) : null;
  const alreadyAt10Sast =
    existingNext &&
    existingNext.getUTCHours() === QUIZ_REMINDER_UTC_HOUR &&
    existingNext.getUTCMinutes() === 0;

  if (!alreadyAt10Sast) {
    await QuizReminderJobState.updateOne(
      { _id: QUIZ_REMINDER_JOB_ID },
      { $set: { nextRunAt: desiredNextRun, lockedUntil: null } }
    );
  }
}

async function runDueUnattemptedQuizReminderJob() {
  const now = new Date();
  const locked = await QuizReminderJobState.findOneAndUpdate(
    { _id: QUIZ_REMINDER_JOB_ID, nextRunAt: { $lte: now }, $or: [{ lockedUntil: null }, { lockedUntil: { $exists: false } }, { lockedUntil: { $lte: now } }] },
    { $set: { lockedUntil: new Date(now.getTime() + QUIZ_REMINDER_LOCK_MS), lastError: "" } },
    { new: true }
  );
  if (!locked) return null;
  try {
    const summary = await sendUnattemptedQuizReminderEmails();
    const completedAt = new Date();
    await QuizReminderJobState.updateOne(
      { _id: QUIZ_REMINDER_JOB_ID },
      { $set: {
          lastRunAt: completedAt,
          nextRunAt: nextQuizReminderAt10Sast(completedAt, true),
          lockedUntil: null,
          lastSentCount: summary.emailsSent,
          lastLearnerCount: summary.learnersWithOutstandingQuizzes,
          lastError: ""
      } }
    );
    console.log("Unattempted quiz reminders sent", summary);
    return summary;
  } catch (error) {
    await QuizReminderJobState.updateOne({ _id: QUIZ_REMINDER_JOB_ID }, { $set: { nextRunAt: new Date(Date.now() + 60 * 60 * 1000), lockedUntil: null, lastError: String(error.message || error) } });
    throw error;
  }
}

/* ------------------ HELPERS ------------------ */
function hashToken(raw) {
  return crypto.createHash("sha256").update(String(raw)).digest("hex");
}

function makeVerifyToken() {
  return crypto.randomBytes(32).toString("hex");
}

function isValidEmail(email) {
  const e = String(email || "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
}

async function generateStudentNumber8() {
  while (true) {
    const num = String(Math.floor(10000000 + Math.random() * 90000000));
    const exists = await User.findOne({ studentNumber: num }).select("_id");
    if (!exists) return num;
  }
}

async function generateUniqueLearnerNumber(accountType) {
  const year = new Date().getFullYear().toString().slice(-2);

  let learnerNumber;
  let exists = true;

  while (exists) {
    const random = Math.floor(10000 + Math.random() * 90000);

    learnerNumber =
      accountType === "learner"
        ? "PO" + year + random
        : "P" + year + random;

    const found = await User.findOne({ learnerNumber }).select("_id");
    if (!found) exists = false;
  }

  return learnerNumber;
}

function makeOtp6() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

function cleanSpaces(s) {
  return String(s || "").trim().replace(/\s+/g, " ");
}

function safeInt(v, fallback = null) {
  const n = Number(v);
  if (!Number.isInteger(n)) return fallback;
  return n;
}

function safeNum(v, fallback = 0) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return n;
}

function normalizeDifficulty(v) {
  const d = String(v || "").toLowerCase().trim();
  if (d === "easy" || d === "moderate" || d === "hard") return d;
  return "moderate";
}

// Practice classification is independent of the legacy difficulty field.
const practiceClassificationKeys = ["practiceCategory", "practiceLevel"];
function hasPracticeClassification(input = {}) {
  return practiceClassificationKeys.some(key => Object.prototype.hasOwnProperty.call(input, key));
}

function readPracticeClassification(quiz = {}) {
  const fallback = normalizeDifficulty(quiz.difficulty) === "easy" ? "foundation" : "advanced";
  if (quiz.practiceCategory === "exam_style") {
    return { practiceCategory: "exam_style", practiceLevel: null };
  }
  return {
    practiceCategory: "textbook",
    practiceLevel: ["foundation", "advanced"].includes(quiz.practiceLevel) ? quiz.practiceLevel : fallback,
  };
}

function resolvePracticeClassification(input = {}, current = {}) {
  const has = key => Object.prototype.hasOwnProperty.call(input, key);
  const read = (key, allowed) => {
    const raw = input[key];
    if (raw == null || raw === "") return null;
    if (typeof raw !== "string" || !allowed.includes(raw.trim().toLowerCase())) {
      throw new Error(`Invalid ${key}. Allowed values: ${allowed.join(", ")}, or null.`);
    }
    return raw.trim().toLowerCase();
  };
  const prior = readPracticeClassification(current);
  const fallback = normalizeDifficulty(current.difficulty) === "easy" ? "foundation" : "advanced";
  const suppliedCategory = has("practiceCategory") ? read("practiceCategory", ["textbook", "exam_style"]) : undefined;
  const suppliedLevel = has("practiceLevel") ? read("practiceLevel", ["foundation", "advanced"]) : undefined;
  let category = suppliedCategory === undefined ? prior.practiceCategory : (suppliedCategory || "textbook");
  // Setting a textbook level alone moves an exam-style assessment to textbook.
  if (suppliedCategory === undefined && suppliedLevel != null) category = "textbook";
  if (category === "exam_style") return { practiceCategory: category, practiceLevel: null };
  let level = suppliedLevel === undefined ? (suppliedCategory === null ? fallback : prior.practiceLevel) : suppliedLevel;
  return { practiceCategory: category, practiceLevel: level || fallback };
}

function quizWithPracticeClassification(quiz) {
  const data = typeof quiz?.toJSON === "function" ? quiz.toJSON() : quiz;
  return { ...data, ...readPracticeClassification(data) };
}

function normalizePaper(v) {
  const p = String(v || "").toLowerCase().trim();
  if (p === "paper1" || p === "paper2") return p;
  return "paper1";
}

function normalizeQuizSubject(value) {
  const subject = String(value || "").trim().toLowerCase();

  if (subject === "mathematics" || subject === "maths" || subject === "math") {
    return "Mathematics";
  }

  if (subject === "physics" || subject === "physical sciences" || subject === "physical science") {
    return "Physics";
  }

  return null;
}
function normalizeQuizAccessLevel(value) {
  return String(value || "").toLowerCase().trim() === "premium"
    ? "premium"
    : "standard";
}

const AssessmentCodeCounterSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    value: { type: Number, default: 0, min: 0 }
  },
  { versionKey: false, timestamps: true }
);

const AssessmentCodeCounter =
  mongoose.models.AssessmentCodeCounter ||
  mongoose.model("AssessmentCodeCounter", AssessmentCodeCounterSchema);

/* ------------------ UNATTEMPTED QUIZ REMINDERS ------------------ */
const QUIZ_REMINDER_INTERVAL_DAYS = Math.max(1, Number(process.env.QUIZ_REMINDER_INTERVAL_DAYS || 3));
const QUIZ_REMINDER_INTERVAL_MS = QUIZ_REMINDER_INTERVAL_DAYS * 24 * 60 * 60 * 1000;
const QUIZ_REMINDER_LOCK_MS = 60 * 60 * 1000;

/* 10:00 South Africa time (SAST, UTC+2) = 08:00 UTC. */
const QUIZ_REMINDER_UTC_HOUR = 8;

function nextQuizReminderAt10Sast(fromDate = new Date(), addIntervalDays = true) {
  const base = new Date(fromDate);
  if (addIntervalDays) {
    base.setUTCDate(base.getUTCDate() + QUIZ_REMINDER_INTERVAL_DAYS);
  }

  return new Date(Date.UTC(
    base.getUTCFullYear(),
    base.getUTCMonth(),
    base.getUTCDate(),
    QUIZ_REMINDER_UTC_HOUR,
    0,
    0,
    0
  ));
}

const QuizReminderJobStateSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  nextRunAt: { type: Date, required: true },
  lastRunAt: { type: Date, default: null },
  lockedUntil: { type: Date, default: null },
  lastSentCount: { type: Number, default: 0 },
  lastLearnerCount: { type: Number, default: 0 },
  lastError: { type: String, default: "" },
}, { versionKey: false, timestamps: true });

const QuizReminderJobState = mongoose.models.QuizReminderJobState || mongoose.model("QuizReminderJobState", QuizReminderJobStateSchema);
const QUIZ_REMINDER_JOB_ID = "unattempted-quiz-reminder-v1";

function normalizeAssessmentContentType(value) {
  const raw = String(value || "")
    .trim()
    .replace(/[\s_-]+/g, "")
    .toLowerCase();

  const aliases = {
    quiz: "quiz",
    quizzes: "quiz",
    activity: "activity",
    activities: "activity",
    homework: "homework",
    homeworks: "homework",
    assignment: "assignment",
    assignments: "assignment",
    test: "test",
    tests: "test",
    exam: "exam",
    exams: "exam",
    examination: "exam",
    examinations: "exam",
    gradechallenge: "gradeChallenge",
    challenge: "gradeChallenge",
    weeklychallenge: "weeklyChallenge",
    challengeoftheweek: "weeklyChallenge",
    weekchallenge: "weeklyChallenge"
  };

  return aliases[raw] || "quiz";
}

function assessmentCodePrefix(contentType) {
  return {
    quiz: "QZ",
    activity: "AC",
    homework: "HW",
    assignment: "AS",
    test: "TS",
    exam: "EX",
    gradeChallenge: "GC",
    weeklyChallenge: "WC"
  }[normalizeAssessmentContentType(contentType)] || "QZ";
}

function assessmentCodeGradePart(grade, contentType) {
  const type = normalizeAssessmentContentType(contentType);

  if (type === "weeklyChallenge") return "00";

  const gradeNumber = Number(grade);

  if (!Number.isInteger(gradeNumber) || gradeNumber < 8 || gradeNumber > 12) {
    throw new Error("Grade must be between 8 and 12 for this assessment type.");
  }

  return String(gradeNumber).padStart(2, "0");
}

function assessmentCounterKey(grade, contentType) {
  return assessmentCodePrefix(contentType) +
    assessmentCodeGradePart(grade, contentType);
}

function buildAssessmentCode(prefixAndGrade, sequence) {
  return `${prefixAndGrade}${String(sequence).padStart(4, "0")}`;
}

async function findHighestExistingAssessmentSequence(grade, contentType) {
  const key = assessmentCounterKey(grade, contentType);
  const pattern = new RegExp(`^${key}(\\d{4})$`, "i");

  const existing = await Quiz.find({
    assessmentCode: { $regex: pattern }
  })
    .select("assessmentCode")
    .lean();

  let highest = 0;

  for (const quiz of existing) {
    const match = String(quiz.assessmentCode || "").match(pattern);
    if (match) highest = Math.max(highest, Number(match[1]) || 0);
  }

  return highest;
}

async function generateAssessmentCode(grade, contentType, excludeQuizId = null) {
  const key = assessmentCounterKey(grade, contentType);
  const pattern = new RegExp(`^${key}(\\d{4})$`, "i");

  const query = {
    assessmentCode: { $regex: pattern }
  };

  if (excludeQuizId && mongoose.Types.ObjectId.isValid(String(excludeQuizId))) {
    query._id = { $ne: excludeQuizId };
  }

  const existing = await Quiz.find(query)
    .select("assessmentCode")
    .lean();

  const usedSequences = new Set();

  for (const quiz of existing) {
    const match = String(quiz.assessmentCode || "").match(pattern);
    if (!match) continue;

    const sequence = Number(match[1]);
    if (Number.isInteger(sequence) && sequence >= 1) {
      usedSequences.add(sequence);
    }
  }

  let sequence = 1;
  while (usedSequences.has(sequence)) {
    sequence += 1;
  }

  return {
    assessmentCode: buildAssessmentCode(key, sequence),
    assessmentSequence: sequence,
    assessmentCounterKey: key
  };
}

function isAssessmentCodeDuplicateError(error) {
  if (error?.code !== 11000) return false;

  const keyPattern = error?.keyPattern || {};
  const keyValue = error?.keyValue || {};
  const message = String(error?.message || "");

  return Boolean(
    keyPattern.assessmentCode ||
    keyValue.assessmentCode ||
    message.includes("assessmentCode")
  );
}

function paperLabel(p) {
  const pp = normalizePaper(p);
  return pp === "paper2" ? "Paper 2" : "Paper 1";
}

function normalizeIndexArray(v) {
  if (!Array.isArray(v)) return [];
  const out = [];
  for (const x of v) {
    const n = Number(x);
    if (Number.isInteger(n) && n >= 0) out.push(n);
  }
  return [...new Set(out)].sort((a, b) => a - b);
}

function isMultiMcqCorrect(chosenIdxs, correctIdxs) {
  const a = normalizeIndexArray(chosenIdxs);
  const b = normalizeIndexArray(correctIdxs);
  if (!b.length) return false;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}


function normalizeStringArray(value, separator = "|") {
  const values = Array.isArray(value)
    ? value
    : String(value ?? "")
        .split(separator);

  return values
    .map((item) => String(item ?? "").trim())
    .filter((item) => item.length > 0);
}

function normalizeLearningObjectives(value) {
  if (Array.isArray(value)) {
    return value
      .map((item) => String(item || "").trim())
      .filter(Boolean);
  }

  return String(value || "")
    .split(/\r?\n|\|/)
    .map((item) => item.replace(/^[•\-*]\s*/, "").trim())
    .filter(Boolean);
}

function normalizeKeywords(value) {
  const values = Array.isArray(value)
    ? value
    : String(value || "").split(/[,|]/);

  return [
    ...new Set(
      values
        .map((item) => String(item || "").trim())
        .filter(Boolean)
    ),
  ];
}

function normalizeFillAnswers(value) {
  if (Array.isArray(value)) {
    return value
      .map((item) => String(item ?? "").trim())
      .filter(Boolean);
  }

  return String(value ?? "")
    .split("|")
    .map((item) => item.trim())
    .filter(Boolean);
}

function normalizeSubmittedFillValues(answer) {
  if (Array.isArray(answer?.fillAnswers)) {
    return answer.fillAnswers.map((value) => String(value ?? "").trim());
  }

  if (Array.isArray(answer?.values)) {
    return answer.values.map((value) => String(value ?? "").trim());
  }

  if (Array.isArray(answer?.typedValues)) {
    return answer.typedValues.map((field) =>
      String(field?.value ?? field?.answer ?? "").trim()
    );
  }

  const combined =
    answer?.textAnswer ??
    answer?.value ??
    answer?.answer ??
    "";

  return String(combined)
    .split("|")
    .map((value) => value.trim());
}

function normalizeQuestionForSave(q) {
  const type = String(q?.type || "mcq").toLowerCase().trim();
  const supportedTypes = ["mcq", "text", "dropdown", "fill", "note"];

  if (!supportedTypes.includes(type)) {
    throw new Error(`Unsupported question type: ${type}`);
  }

  q.type = type;
  q.text = String(q?.text || "").trim();
  q.imageUrl = String(q?.imageUrl || "").trim();
  q.imageAlt = String(q?.imageAlt || "").trim();
  q.imageSource = String(q?.imageSource || "").trim();
  q.hint = String(q?.hint || "").trim();
  q.solution = String(q?.solution || "").trim();
  q.instruction = String(q?.instruction || "").trim();

  if (!q.text) {
    throw new Error("Each block must have text.");
  }

  if (type === "note") {
    q.points = 0;
    q.options = [];
    q.correctIndex = -1;
    q.correctIndexes = [];
    q.isMultiSelect = false;
    q.correctText = "";
    q.answerFields = [];
    q.fillAnswers = [];
    q.dropdownPlaceholder = "";
    q.allowPartialMarks = false;
    return q;
  }

  const points = safeInt(q?.points, 1);
  if (!Number.isInteger(points) || points < 1) {
    throw new Error("Each question must have marks (points) of 1 or more.");
  }
  q.points = points;

  if (type === "text") {
    const rawCorrectText = String(
      q?.correctText ?? q?.answer ?? q?.correctAnswer ?? ""
    ).trim();

    const keyedCorrectValues = new Map();
    const positionalCorrectValues = [];

    rawCorrectText
      .split("|")
      .map((part) => String(part || "").trim())
      .filter(Boolean)
      .forEach((part, index) => {
        const equalsAt = part.indexOf("=");
        if (equalsAt > 0) {
          const rawKey = part.slice(0, equalsAt).trim();
          const rawValue = part.slice(equalsAt + 1).trim();
          const normalizedKey = normalizeTypedFieldKey(
            rawKey,
            `answer_${index + 1}`
          );
          if (normalizedKey) keyedCorrectValues.set(normalizedKey, rawValue);
          positionalCorrectValues.push(rawValue);
        } else {
          positionalCorrectValues.push(part);
        }
      });

    const answerFields = Array.isArray(q?.answerFields)
      ? q.answerFields
          .map((field, index) => {
            const key = normalizeTypedFieldKey(
              field?.key,
              `answer_${index + 1}`
            );

            let correctAnswer = String(
              field?.correctAnswer ?? field?.answer ?? ""
            ).trim();

            if (correctAnswer.includes("|") || /^[^=|]+\s*=/.test(correctAnswer)) {
              correctAnswer = "";
            }

            return {
              key,
              prefix: String(field?.prefix ?? field?.label ?? "").trim(),
              suffix: String(field?.suffix ?? field?.unit ?? "").trim(),
              correctAnswer:
                correctAnswer ||
                keyedCorrectValues.get(key) ||
                positionalCorrectValues[index] ||
                "",
            };
          })
          .filter((field) => field.key)
      : [];

    if (!rawCorrectText && answerFields.length === 0) {
      throw new Error(
        "Typed questions must have a correct answer or at least one Answer Field."
      );
    }

    if (answerFields.some((field) => !field.correctAnswer)) {
      throw new Error("Every Answer Field must have a correct answer.");
    }

    const fieldKeys = answerFields.map((field) => field.key);
    if (new Set(fieldKeys).size !== fieldKeys.length) {
      throw new Error("Answer Field keys must be unique.");
    }

    const mode = String(q?.textAnswerMode || "exact").toLowerCase().trim();
    const allowedModes = [
      "exact",
      "contains",
      "number_tolerance",
      "unordered",
      "expression",
    ];

    if (!allowedModes.includes(mode)) {
      throw new Error(`Invalid textAnswerMode: ${mode}`);
    }

    let numberTolerance = 0;
    if (mode === "number_tolerance") {
      numberTolerance = Number(q?.numberTolerance ?? 0);
      if (!Number.isFinite(numberTolerance) || numberTolerance < 0) {
        throw new Error("Invalid numberTolerance.");
      }
    }

    q.answerPrefix = String(q?.answerPrefix || "").trim();
    q.answerSuffix = String(q?.answerSuffix || q?.unit || "").trim();
    q.unit = String(q?.unit || q?.answerSuffix || "").trim();
    q.answerFields = answerFields;
    q.correctText =
      answerFields.length > 0
        ? answerFields
            .map((field) => `${field.key}=${field.correctAnswer}`)
            .join("|")
        : rawCorrectText;
    q.textAnswerMode = mode;
    q.numberTolerance = numberTolerance;
    q.options = [];
    q.correctIndex = -1;
    q.correctIndexes = [];
    q.isMultiSelect = false;
    q.fillAnswers = [];
    q.dropdownPlaceholder = "";
    q.allowPartialMarks = false;
    return q;
  }

  if (type === "dropdown") {
    const options = normalizeStringArray(q?.options ?? q?.dropdownOptions ?? "");
    if (options.length < 2) {
      throw new Error("Dropdown questions must have at least 2 options.");
    }

    const correctText = String(
      q?.correctText ?? q?.answer ?? q?.correctAnswer ?? ""
    ).trim();

    if (!correctText || !options.includes(correctText)) {
      throw new Error("Dropdown answer must match one of the dropdown options.");
    }

    q.options = options;
    q.correctText = correctText;
    q.dropdownPlaceholder =
      String(q?.dropdownPlaceholder || "Select an answer").trim() ||
      "Select an answer";
    q.correctIndex = -1;
    q.correctIndexes = [];
    q.isMultiSelect = false;
    q.answerFields = [];
    q.fillAnswers = [];
    q.allowPartialMarks = false;
    return q;
  }

  if (type === "fill") {
    const fillAnswers = normalizeFillAnswers(
      q?.fillAnswers ?? q?.answer ?? q?.correctText ?? ""
    );

    if (!fillAnswers.length) {
      throw new Error("Fill questions must have at least one correct answer.");
    }

    q.fillAnswers = fillAnswers;
    q.allowPartialMarks = q?.allowPartialMarks !== false;
    q.options = [];
    q.correctIndex = -1;
    q.correctIndexes = [];
    q.isMultiSelect = false;
    q.correctText = "";
    q.answerFields = [];
    q.dropdownPlaceholder = "";
    return q;
  }

  const options = normalizeStringArray(q?.options ?? "");
  if (options.length < 2) {
    throw new Error("MCQ must have at least 2 options.");
  }

  q.options = options;
  const indexes = normalizeIndexArray(q?.correctIndexes || []);
  const wantsMulti = Boolean(q?.isMultiSelect) || indexes.length >= 2;

  if (wantsMulti) {
    if (!indexes.length || indexes.some((index) => index >= options.length)) {
      throw new Error("MCQ correctIndexes must be within options.");
    }
    q.isMultiSelect = indexes.length > 1;
    q.correctIndexes = indexes;
    q.correctIndex = indexes.length === 1 ? indexes[0] : -1;
  } else {
    const correctIndex = Number(q?.correctIndex);
    if (
      !Number.isInteger(correctIndex) ||
      correctIndex < 0 ||
      correctIndex >= options.length
    ) {
      throw new Error("MCQ correctIndex must be within options.");
    }
    q.correctIndex = correctIndex;
    q.correctIndexes = [correctIndex];
    q.isMultiSelect = false;
  }

  q.correctText = "";
  q.answerFields = [];
  q.fillAnswers = [];
  q.dropdownPlaceholder = "";
  q.allowPartialMarks = false;
  return q;
}

function toPublicProfile(user) {
  return {
    _id: user._id,
    firstName: user.firstName || "",
    surname: user.surname || "",
    fullName: user.fullName || "",
    username: user.username || "",
    email: user.email || "",
    grade: user.grade ?? "",
    curriculum: user.curriculum || "",
    accountType: user.accountType || "",
    userCategory: user.userCategory || "learner",
    country: user.country || "ZA",
    role: user.role || "",
    onboardingCompleted: user.onboardingCompleted === true && hasCompleteLearnerOnboardingProfile(user),
    learnerNumber: user.learnerNumber || user.studentNumber || "",
    studentNumber: user.studentNumber || "",
    profileHeadline: user.profileHeadline || "",
    profilePhoto: user.profilePhoto || "",
    province: user.province || "",
    district: user.district || "",
    gender: user.gender || "",
    cellphone: user.cellphone || "",
    guardianCellphone: user.guardianCellphone || "",
    schoolName: user.schoolName || "",
    currentMarkRange: user.currentMarkRange || "",
    howDidYouHearAboutUs: user.howDidYouHearAboutUs || "",
    howDidYouHearAboutUsOther: user.howDidYouHearAboutUsOther || "",
    guestReasons: Array.isArray(user.guestReasons) ? user.guestReasons : [],
    otherReason: user.otherReason || "",
    guestMessage: user.guestMessage || "",
    emailVerified: !!user.emailVerified,
    phoneVerified: !!user.phoneVerified,
    joinedYear: user.createdAt ? new Date(user.createdAt).getFullYear() : "",
  };
}

function getPeriodStart(period) {
  const now = new Date();

  if (period === "weekly") {
    const d = new Date(now);
    const day = d.getDay();
    const diff = day === 0 ? 6 : day - 1;
    d.setDate(d.getDate() - diff);
    d.setHours(0, 0, 0, 0);
    return d;
  }

  if (period === "monthly") {
    const d = new Date(now.getFullYear(), now.getMonth(), 1);
    d.setHours(0, 0, 0, 0);
    return d;
  }

  return null;
}

function safeTrim(v) {
  return String(v || "").trim();
}

function isPrivilegedRole(role) {
  return ["admin", "tester"].includes(String(role || "").toLowerCase().trim());
}

function canManageQuizzes(role) {
  return ["admin", "editor", "tester"].includes(
    String(role || "").toLowerCase().trim()
  );
}

function validDateOrNull(value) {
  if (!value) return null;
  const d = new Date(value);
  return isNaN(d.getTime()) ? "INVALID" : d;
}

const profilePhotoStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, profileUploadDir);
  },
  filename: function (req, file, cb) {
    const ext = path.extname(file.originalname || "").toLowerCase() || ".jpg";
    const safeExt = [".jpg", ".jpeg", ".png", ".webp"].includes(ext) ? ext : ".jpg";
    cb(null, `user-${req.user.userId}-${Date.now()}${safeExt}`);
  },
});

function profilePhotoFilter(req, file, cb) {
  const allowed = ["image/jpeg", "image/png", "image/webp"];
  if (!allowed.includes(file.mimetype)) {
    return cb(new Error("Only JPG, PNG, and WEBP images are allowed."));
  }
  cb(null, true);
}

const uploadProfilePhoto = multer({
  storage: profilePhotoStorage,
  fileFilter: profilePhotoFilter,
  limits: { fileSize: 3 * 1024 * 1024 },
});


/* ------------------ SOUTH AFRICAN SCHOOL DIRECTORY ------------------ */
/*
 * Central school directory used by registration and OAuth onboarding.
 * Existing learner school names are also searched, so the directory can
 * progressively clean historical data without breaking old accounts.
 */
const SchoolDirectorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    normalizedName: { type: String, required: true, trim: true, index: true },

    province: { type: String, default: "", trim: true, index: true },
    district: { type: String, default: "", trim: true, index: true },

    /* DBE identifiers / useful official metadata */
    emisNumber: { type: String, default: "", trim: true, index: true },
    status: { type: String, default: "", trim: true },
    sector: { type: String, default: "", trim: true },
    phase: { type: String, default: "", trim: true },
    townCity: { type: String, default: "", trim: true },

    normalizedKey: { type: String, required: true, unique: true, index: true },

    source: {
      type: String,
      enum: ["registration", "oauth", "existing_user", "admin", "official_import"],
      default: "registration",
      index: true,
    },

    masterlistYear: { type: Number, default: null },
    masterlistQuarter: { type: Number, default: null },
    lastOfficialImportAt: { type: Date, default: null },

    active: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

const SchoolDirectory =
  mongoose.models.SchoolDirectory ||
  mongoose.model("SchoolDirectory", SchoolDirectorySchema);



function normalizeSchoolText(value) {
  return cleanSpaces(value || "")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeSchoolKeyPart(value) {
  return normalizeSchoolText(value)
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function buildSchoolDirectoryKey(name, province = "", district = "") {
  return [
    normalizeSchoolKeyPart(name),
    normalizeSchoolKeyPart(province),
    normalizeSchoolKeyPart(district),
  ].join("|");
}

async function ensureSchoolDirectoryEntry({
  name,
  province = "",
  district = "",
  source = "registration",
} = {}) {
  const cleanName = normalizeSchoolText(name);
  if (!cleanName) return null;

  const cleanProvince = normalizeSchoolText(province);
  const cleanDistrict = normalizeSchoolText(district);
  const normalizedName = normalizeSchoolKeyPart(cleanName);
  const normalizedKey = buildSchoolDirectoryKey(
    cleanName,
    cleanProvince,
    cleanDistrict
  );

  return SchoolDirectory.findOneAndUpdate(
    { normalizedKey },
    {
      $setOnInsert: {
        name: cleanName,
        normalizedName,
        province: cleanProvince,
        district: cleanDistrict,
        normalizedKey,
        source,
        active: true,
      },
    },
    {
      new: true,
      upsert: true,
      setDefaultsOnInsert: true,
    }
  );
}




/* ------------------ RATE LIMIT ------------------ */
/* ------------------ RATE LIMIT ------------------ */
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    message: "Too many login attempts. Please try again later.",
  },
});

const registerLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    message: "Too many registration attempts. Please try again later.",
  },
});

/* ------------------ PAYFAST HELPERS ------------------ */
const PAYFAST_MERCHANT_ID = (process.env.PAYFAST_MERCHANT_ID || "").trim();
const PAYFAST_MERCHANT_KEY = (process.env.PAYFAST_MERCHANT_KEY || "").trim();
const PAYFAST_PASSPHRASE = (process.env.PAYFAST_PASSPHRASE || "").trim();
const PAYFAST_MODE = String(process.env.PAYFAST_MODE || "false").trim() === "true";
const APP_URL = String(process.env.APP_URL || "").trim().replace(/\/$/, "");
const API_URL = String(
  process.env.API_URL || process.env.RENDER_EXTERNAL_URL || ""
).trim().replace(/\/$/, "");

function payfastProcessUrl(testMode) {
  return testMode
    ? "https://sandbox.payfast.co.za/eng/process"
    : "https://www.payfast.co.za/eng/process";
}

function payfastValidateUrl(testMode) {
  return testMode
    ? "https://sandbox.payfast.co.za/eng/query/validate"
    : "https://www.payfast.co.za/eng/query/validate";
}

function pfEncode(val) {
  // Match PHP urlencode used by PayFast, including punctuation.
  return encodeURIComponent(String(val).trim())
    .replace(/[!'()*~]/g, ch => "%" + ch.charCodeAt(0).toString(16).toUpperCase())
    .replace(/%20/g, "+");
}

function buildPayfastSignature(data, passphrase = "") {
  let output = "";

  for (const key in data) {
    if (
      Object.prototype.hasOwnProperty.call(data, key) &&
      key !== "signature" &&
      data[key] !== undefined &&
      data[key] !== null &&
      data[key] !== ""
    ) {
      output += `${key}=${pfEncode(data[key])}&`;
    }
  }

  if (passphrase) {
    output += `passphrase=${pfEncode(passphrase)}&`;
  }

  output = output.slice(0, -1);
  return crypto.createHash("md5").update(output).digest("hex");
}

// ITN signatures include blank fields, unlike checkout signatures.
function payfastItnParameters(data) {
  return Object.entries(data).filter(([key]) => key !== "signature")
    .map(([key, value]) => `${key}=${encodeURIComponent(value).replace(/[!'()*~]/g, ch => "%" + ch.charCodeAt(0).toString(16).toUpperCase()).replace(/%20/g, "+")}`).join("&");
}
async function validatePayfastData(pfData) {
  const url = payfastValidateUrl(PAYFAST_MODE);
  const body = payfastItnParameters(pfData);

  const resp = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
    signal: AbortSignal.timeout(15000),
  });

  const text = await resp.text();
  const valid = resp.ok && String(text || "").trim().toUpperCase() === "VALID";
  console.info("PayFast ITN confirmation:", resp.status, valid ? "VALID" : "INVALID");
  return valid;
}

/* ------------------ CORS ------------------ */
const ALLOWED_ORIGINS = [
  process.env.APP_URL,
  process.env.FRONTEND_URL,
  "https://practiceonline.co.za",
  "https://www.practiceonline.co.za",
  "http://localhost:3000",
  "http://localhost:5500",
  "http://127.0.0.1:5500",
].filter(Boolean);

app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin) return cb(null, true);
      if (ALLOWED_ORIGINS.includes(origin)) return cb(null, true);
      if (origin.endsWith(".netlify.app")) return cb(null, true);
      if (origin.endsWith(".onrender.com")) return cb(null, true);

      return cb(new Error(`CORS blocked: ${origin}`), false);
    },
    credentials: true,
  })
);

app.options("*", cors());

/* ------------------ HEALTH ------------------ */
app.get("/", (req, res) => res.send("Practice Online API running"));
app.get("/api/health", (req, res) =>
  res.json({ ok: true, time: new Date().toISOString() })
);


/* ------------------ SCHOOL DIRECTORY SEARCH ------------------ */
app.get("/api/schools", async (req, res) => {
  try {
    const search = normalizeSchoolText(req.query.search || "");
    const province = normalizeSchoolText(req.query.province || "");
    const district = normalizeSchoolText(req.query.district || "");

    /*
     * For South African learners, province/district can be used to browse
     * the dropdown even before the learner types a search term.
     */
    if (!search && !province && !district) {
      return res.json([]);
    }

    const directoryQuery = {
      active: { $ne: false },
    };

    if (search) {
      const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      directoryQuery.name = new RegExp(escapedSearch, "i");
    }

    if (province) {
      directoryQuery.province = {
        $regex: new RegExp(
          `^${province.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
          "i"
        ),
      };
    }

    if (district) {
      directoryQuery.district = {
        $regex: new RegExp(
          `^${district.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
          "i"
        ),
      };
    }

    const directorySchools = await SchoolDirectory.find(directoryQuery)
      .select("name province district source emisNumber status sector phase townCity")
      .sort({ name: 1 })
      .limit(150)
      .lean();

    const historicNames = search
      ? await User.distinct("schoolName", {
          schoolName: new RegExp(
            search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
            "i"
          ),
          role: "learner",
        })
      : [];

    const seen = new Set();
    const results = [];

    function matchesFilters(item) {
      const itemProvince = normalizeSchoolText(item?.province || "");
      const itemDistrict = normalizeSchoolText(item?.district || "");
      const itemName = normalizeSchoolText(item?.name || "");

      if (
        province &&
        itemProvince &&
        itemProvince.toLowerCase() !== province.toLowerCase()
      ) {
        return false;
      }

      if (
        district &&
        itemDistrict &&
        itemDistrict.toLowerCase() !== district.toLowerCase()
      ) {
        return false;
      }

      if (
        search &&
        !itemName.toLowerCase().includes(search.toLowerCase())
      ) {
        return false;
      }

      return true;
    }

    function addResult(item) {
      const name = normalizeSchoolText(item?.name || "");
      if (!name || !matchesFilters(item)) return;

      const p = normalizeSchoolText(item?.province || "");
      const d = normalizeSchoolText(item?.district || "");
      const key = buildSchoolDirectoryKey(name, p, d);

      if (seen.has(key)) return;
      seen.add(key);

      results.push({
        name,
        province: p,
        district: d,
        source: item?.source || "existing_user",
        emisNumber: String(item?.emisNumber || "").trim(),
        status: String(item?.status || "").trim(),
        sector: String(item?.sector || "").trim(),
        phase: String(item?.phase || "").trim(),
        townCity: String(item?.townCity || "").trim(),
      });
    }

    directorySchools.forEach(addResult);

    for (const schoolName of historicNames) {
      addResult({
        name: schoolName,
        province: "",
        district: "",
        source: "existing_user",
      });
    }

    results.sort((a, b) => {
      const aExact =
        search && a.name.toLowerCase() === search.toLowerCase() ? 0 : 1;
      const bExact =
        search && b.name.toLowerCase() === search.toLowerCase() ? 0 : 1;

      return aExact - bExact || a.name.localeCompare(b.name);
    });

    return res.json(results.slice(0, 150));
  } catch (error) {
    console.error("GET /api/schools error:", error);
    return res.status(500).json({
      message: "Could not search schools.",
    });
  }
});


/* ------------------ TEST EMAIL ------------------ */
app.get("/test-email", (req, res) => res.sendStatus(404));
app.post("/test-email", (req, res, next) => {
  if (process.env.ENABLE_TEST_EMAIL_ROUTE !== "true") return res.sendStatus(404);
  next();
}, authRequired, privilegedStaffOnly, async (req, res) => {
  const to = String(SUPPORT_NOTIFICATION_EMAIL || "").trim();
  if (!to) return res.status(503).json({ message: "Support email is not configured." });
  try {
    await sendEmail({
      to,
      subject: "Brevo test",
      text: "Email sending works.",
      html: "<strong>Email sending works.</strong>",
    });
    res.json({ message: "Test email sent to the configured support address." });
  } catch {
    console.error("Brevo test email failed");
    res.status(500).json({ message: "Test email could not be sent." });
  }
});

/* ------------------ AUTH MIDDLEWARE ------------------ */
async function authRequired(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json({ message: "Missing token" });
  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
    if (!/^[a-f0-9]{24}$/i.test(String(decoded?.userId || ""))) throw new Error("Invalid identity");
  } catch {
    return res.status(401).json({ message: "Invalid token" });
  }
  try {
    const user = await User.findById(decoded.userId).select("role").lean();
    const principal = user || await Employee.findById(decoded.userId).select("role").lean();
    if (!principal) return res.status(401).json({ message: "Account not found. Please sign in again." });
    req.user = { ...decoded, role: principal.role };
    return next();
  } catch (error) {
    console.error("Authentication lookup failed", error.message);
    return res.status(503).json({ message: "Authentication temporarily unavailable." });
  }
}

function privilegedStaffOnly(req, res, next) {
  res.set("Cache-Control", "no-store");
  if (!isPrivilegedRole(req.user?.role)) return res.status(403).json({ message: "Admin/tester only." });
  return next();
}

async function adminOnly(req, res, next) {
  try {
    const u = await User.findById(req.user.userId).select("role");
    if (!u) return res.status(401).json({ message: "User " });

    if (!isPrivilegedRole(u.role)) {
      return res.status(403).json({ message: "Admin/tester only" });
    }

    next();
  } catch {
    res.status(500).json({ message: "Server error" });
  }
}
async function employeeAdminOnly(req, res, next) {
  try {
    const employee = await Employee.findById(req.user.userId).select("role");

    if (!employee) {
      return res.status(401).json({
        message: "Employee not found."
      });
    }

    const role = String(employee.role || "").toLowerCase();

    if (!["admin", "tester"].includes(role)) {
      return res.status(403).json({
        message: "Only admin can edit or remove potential clients."
      });
    }

    next();
  } catch (error) {
    console.error(error);
    return res.status(500).json({
      message: "Server error."
    });
  }
}

async function quizManagerOnly(req, res, next) {
  try {
    const u = await User.findById(req.user.userId).select("role");
    if (!u) return res.status(401).json({ message: "User not found" });

    if (!canManageQuizzes(u.role)) {
      return res.status(403).json({ message: "Admin/editor/tester only" });
    }

    next();
  } catch {
    res.status(500).json({ message: "Server error" });
  }
}
/* ------------------ POTENTIAL CLIENTS ------------------ */

app.get(
  "/api/finance/potential-clients",
  authRequired,
  privilegedStaffOnly,
  async (req, res) => {
    try {
      const users = await User.find({
        role: "learner"
      })
        .select(
          "_id fullName username email cellphone guardianCellphone grade province district accountType learnerNumber createdAt emailVerified"
        )
        .sort({ createdAt: -1 })
        .lean();

      return res.json(users);
    } catch (error) {
      console.error(
        "GET /api/finance/potential-clients error:",
        error
      );

      return res.status(500).json({
        message: "Could not load potential clients."
      });
    }
  }
);

app.patch("/api/finance/potential-clients/:id", authRequired, employeeAdminOnly, async (req, res) => {
  try {
    const allowedUpdates = {};

    const fields = [
      "fullName",
      "username",
      "email",
      "cellphone",
      "guardianCellphone",
      "grade",
      "schoolName",
      "currentMarkRange",
      "province",
      "district",
      "accountType"
    ];

    fields.forEach((field) => {
      if (req.body[field] !== undefined) {
        allowedUpdates[field] = req.body[field];
      }
    });

    if (allowedUpdates.email) {
      allowedUpdates.email = String(allowedUpdates.email).trim().toLowerCase();
    }

    if (allowedUpdates.grade !== undefined && allowedUpdates.grade !== "") {
      allowedUpdates.grade = Number(allowedUpdates.grade);
    }

    const user = await User.findOneAndUpdate(
      {
        _id: req.params.id,
        role: "learner",
      },
      { $set: allowedUpdates },
      {
        new: true,
        runValidators: true,
      }
    ).select(
      "fullName username email cellphone guardianCellphone grade schoolName currentMarkRange province district accountType learnerNumber createdAt"
    );

    if (!user) {
      return res.status(404).json({
        message: "Potential client not found.",
      });
    }

    return res.json({
      message: "Potential client updated successfully.",
      user,
    });
  } catch (error) {
    console.error("PATCH /api/finance/potential-clients/:id error:", error);

    return res.status(500).json({
      message: "Could not update potential client.",
    });
  }
});

app.delete("/api/finance/potential-clients/:id", authRequired, employeeAdminOnly, async (req, res) => {
  try {
    const user = await User.findOneAndDelete({
      _id: req.params.id,
      role: "learner",
    });

    if (!user) {
      return res.status(404).json({
        message: "Potential client not found.",
      });
    }

    return res.json({
      message: "Potential client removed successfully.",
    });
  } catch (error) {
    console.error("DELETE /api/finance/potential-clients/:id error:", error);

    return res.status(500).json({
      message: "Could not remove potential client.",
    });
  }
});

/* ------------------ QUIZ REMINDER ADMIN CONTROLS ------------------ */
app.post("/api/admin/jobs/unattempted-quiz-reminders/run", authRequired, adminOnly, async (req, res) => {
  try {
    const summary = await sendUnattemptedQuizReminderEmails();
    const completedAt = new Date();
    await QuizReminderJobState.updateOne(
      { _id: QUIZ_REMINDER_JOB_ID },
      { $set: {
          lastRunAt: completedAt,
          nextRunAt: nextQuizReminderAt10Sast(completedAt, true),
          lockedUntil: null,
          lastSentCount: summary.emailsSent,
          lastLearnerCount: summary.learnersWithOutstandingQuizzes,
          lastError: ""
      } },
      { upsert: true }
    );
    return res.json({ message: "Unattempted quiz reminder batch completed.", intervalDays: QUIZ_REMINDER_INTERVAL_DAYS, ...summary });
  } catch (error) {
    console.error("Manual quiz reminder batch failed:", error.message);
    return res.status(500).json({ message: "Could not send unattempted quiz reminders." });
  }
});

app.get("/api/admin/jobs/unattempted-quiz-reminders/status", authRequired, adminOnly, async (req, res) => {
  try {
    const state = await QuizReminderJobState.findById(QUIZ_REMINDER_JOB_ID).lean();
    return res.json({ intervalDays: QUIZ_REMINDER_INTERVAL_DAYS, state: state || null });
  } catch {
    return res.status(500).json({ message: "Could not load quiz reminder status." });
  }
});

/* ------------------ LEARNER RESULTS ------------------ */

app.get("/api/admin/learner-results", authRequired, privilegedStaffOnly, async (req, res) => {
  try {
    const results = await Result.find({})
      .populate(
        "userId",
        "fullName username email learnerNumber grade province district cellphone guardianCellphone accountType"
      )
      .populate(
        "quizId",
        "title topic grade paper difficulty"
      )
      .sort({ attemptedAt: -1, createdAt: -1 })
      .lean();

    const rows = results.map((result) => {
      const learner = result.userId || {};
      const quiz = result.quizId || {};

      return {
        _id: result._id,

        learnerName: learner.fullName || learner.username || "",
        username: learner.username || "",
        email: learner.email || "",
        learnerNumber: learner.learnerNumber || "",
        cellphone: learner.cellphone || "",
        guardianCellphone: learner.guardianCellphone || "",

        grade: learner.grade || result.grade || quiz.grade || "",
        province: learner.province || "",
        district: learner.district || "",

        quizTitle: result.title || quiz.title || "Assessment",
        topic: result.topic || quiz.topic || "General",
        paper: quiz.paper || "",
        difficulty: quiz.difficulty || "",

        score: result.score || 0,
        total: result.total || 0,
        percent: result.percent || 0,
        status: result.status || "",

        timeTakenSeconds: result.timeTakenSeconds || 0,
        attemptNo: result.attemptNo || 1,
        isAdminAttempt: !!result.isAdminAttempt,

        submittedAt: result.attemptedAt || result.createdAt,
        assessmentCode: quiz.assessmentCode || "",
        accessLevel: quiz.accessLevel || "standard",
      };
    });

    return res.json(rows);
  } catch (error) {
    console.error("GET /api/admin/learner-results error:", error);

    return res.status(500).json({
      message: "Could not load learner results.",
    });
  }
});
app.patch("/api/admin/learner-results/:id", authRequired, employeeAdminOnly, async (req, res) => {
  try {
    const allowedUpdates = {};

    const fields = [
      "score",
      "total",
      "percent",
      "status",
      "topic",
      "title",
      "grade",
      "timeTakenSeconds"
    ];

    fields.forEach((field) => {
      if (req.body[field] !== undefined) {
        allowedUpdates[field] = req.body[field];
      }
    });

    if (allowedUpdates.score !== undefined) {
      allowedUpdates.score = Number(allowedUpdates.score);
    }

    if (allowedUpdates.total !== undefined) {
      allowedUpdates.total = Number(allowedUpdates.total);
    }

    if (allowedUpdates.percent !== undefined) {
      allowedUpdates.percent = Number(allowedUpdates.percent);
    }

    if (allowedUpdates.grade !== undefined && allowedUpdates.grade !== "") {
      allowedUpdates.grade = Number(allowedUpdates.grade);
    }

    const result = await Result.findByIdAndUpdate(
      req.params.id,
      { $set: allowedUpdates },
      { new: true, runValidators: true }
    );

    if (!result) {
      return res.status(404).json({
        message: "Learner result not found."
      });
    }

    return res.json({
      message: "Learner result updated successfully.",
      result
    });

  } catch (error) {
    console.error("PATCH /api/admin/learner-results/:id error:", error);

    return res.status(500).json({
      message: "Could not update learner result."
    });
  }
});

app.delete("/api/admin/learner-results/:id", authRequired, employeeAdminOnly, async (req, res) => {
  try {
    const result = await Result.findByIdAndDelete(req.params.id);

    if (!result) {
      return res.status(404).json({
        message: "Learner result not found."
      });
    }

    return res.json({
      message: "Learner result removed successfully."
    });

  } catch (error) {
    console.error("DELETE /api/admin/learner-results/:id error:", error);

    return res.status(500).json({
      message: "Could not remove learner result."
    });
  }
});

/* ------------------ PUBLISH HELPERS ------------------ */
async function sendPublishedQuizEmails(quiz) {
  if (!quiz || !quiz.sendPublishEmail) return;

  try {
    const contentType = normalizeAssessmentContentType(quiz.contentType);
    const notifyAllGrades =
      contentType === "weeklyChallenge" ||
      quiz.isForAllLearners === true ||
      String(quiz.audience || "").toLowerCase() === "all";

    const query = {
      role: "learner",
      accountType: { $in: ["learner", "practice"] },
      email: { $exists: true, $ne: "" },
      emailVerified: true,
    };

    if (!notifyAllGrades) query.grade = quiz.grade;

    const learners = await User.find(query)
      .select("email fullName username")
      .lean();

    if (!learners.length) {
      console.log("No eligible learners found to notify.");
      return;
    }

    const typeLabel = assessmentContentTypeLabel(contentType);
    const totalMarks = calculateAssessmentTotalMarks(quiz);
    const publishedText = formatEmailDate(quiz.publishedAt || quiz.publishAt);
    const availableFromText = formatEmailDate(quiz.availableFrom);
    const availableUntilText = formatEmailDate(quiz.availableUntil);
    const marksReleaseText = formatEmailDate(quiz.marksReleaseAt);
    const instructions = String(
      quiz.assessmentInstructions || quiz.instructions || ""
    ).trim();

    const link =
      "https://practiceonline.co.za/login.html?next=" +
      encodeURIComponent(`attempt.html?quizId=${String(quiz._id || "")}`);

    for (const learner of learners) {
      const displayName = learner.fullName || learner.username || "Learner";

      const details = [
        ["Content Type", typeLabel],
        ["Assessment", quiz.title || "Assessment"],
        ["Assessment Code", quiz.assessmentCode],
        ["Subject", quiz.subject],
        ["Grade", notifyAllGrades ? "All eligible learners" : quiz.grade ? `Grade ${quiz.grade}` : ""],
        ["Topic", quiz.topic],
        ["Subtopic", quiz.subtopic],
        ["Paper", quiz.paper ? paperLabel(quiz.paper) : ""],
        ["Difficulty", quiz.difficulty],
        ["Time Limit", Number(quiz.timeLimitMinutes) > 0 ? `${quiz.timeLimitMinutes} minutes` : ""],
        ["Total Marks", totalMarks > 0 ? totalMarks : ""],
        ["Published", publishedText],
        ["Available From", availableFromText],
        ["Submission Closes", availableUntilText],
        ["Marks Release", marksReleaseText],
      ].filter(([, value]) => value !== "" && value !== null && value !== undefined);

      const rows = details.map(([label, value]) => `
        <tr>
          <td style="padding:7px 10px;font-weight:700;">${escapeEmailHtml(label)}</td>
          <td style="padding:7px 10px;">${escapeEmailHtml(value)}</td>
        </tr>
      `).join("");

      const html = `
        <div style="font-family:Inter,Arial,sans-serif;line-height:1.65;color:#111827;">
          <p>Hello ${escapeEmailHtml(displayName)},</p>
          <p>A new <strong>${escapeEmailHtml(typeLabel)}</strong> is available on Practice Online.</p>

          <table style="border-collapse:collapse;width:100%;max-width:720px;margin:16px 0;">
            ${rows}
          </table>

          ${instructions ? `
            <p><strong>Instructions</strong></p>
            <p style="white-space:pre-line;">${escapeEmailHtml(instructions)}</p>
          ` : ""}

          <p style="margin:22px 0;">
            <a href="${link}" target="_blank"
              style="display:inline-block;padding:12px 22px;background:#1b1648;color:#fff;text-decoration:none;border-radius:4px;font-weight:700;">
              Open Assessment
            </a>
          </p>

          <p>Kind Regards,<br><strong>Practice Online Team</strong></p>
        </div>
      `;

      const plainText = [
        `Hello ${displayName},`,
        "",
        `A new ${typeLabel} is available on Practice Online.`,
        "",
        ...details.map(([label, value]) => `${label}: ${value}`),
        instructions ? `Instructions: ${instructions}` : "",
        "",
        `Open Assessment: ${link}`,
        "",
        "Kind Regards,",
        "Practice Online Team",
      ].filter(Boolean).join("\n");

      try {
        await sendEmail({
          to: learner.email,
          subject: `New ${typeLabel}: ${quiz.title || "Assessment"}`,
          html,
          text: plainText,
        });
      } catch (emailError) {
        console.error(
          `Assessment email failed for ${learner.email}:`,
          emailError.message
        );
      }
    }

    console.log(`Notified ${learners.length} eligible learners.`);
  } catch (error) {
    console.error("Assessment publish email failed:", error.message);
  }
}

async function autoPublishScheduledQuizzes() {
  try {
    const now = new Date();

    const dueQuizzes = await Quiz.find({
      isPublished: true,
      publishAt: { $ne: null, $lte: now },
      publishedAt: null,
    });

    for (const quiz of dueQuizzes) {
      quiz.publishedAt = now;
      await quiz.save();

      if (quiz.sendPublishEmail) {
        await sendPublishedQuizEmails(quiz);
      }
    }
  } catch (e) {
    console.error("autoPublishScheduledQuizzes error:", e.message);
  }
}

/* ------------------ ASSESSMENT CODE MIGRATION ------------------ */
/*
 * Run once after deployment:
 * POST /api/admin/migrate-assessment-codes
 */
app.post(
  "/api/admin/migrate-assessment-codes",
  authRequired,
  adminOnly,
  async (req, res) => {
    try {
      const quizzes = await Quiz.find({})
        .sort({ createdAt: 1, _id: 1 });

      const nextByKey = new Map();
      const updates = [];
      let skipped = 0;

      for (const quiz of quizzes) {
        const type =
          normalizeAssessmentContentType(quiz.contentType);

        const grade =
          type === "weeklyChallenge"
            ? null
            : quiz.grade;

        let key;

        try {
          key = assessmentCounterKey(grade, type);
        } catch {
          skipped += 1;
          continue;
        }

        const sequence = (nextByKey.get(key) || 0) + 1;
        nextByKey.set(key, sequence);

        const newCode = buildAssessmentCode(key, sequence);

        if (quiz.assessmentCode !== newCode) {
          quiz.assessmentCode = newCode;
          await quiz.save();
        }

        updates.push({
          quizId: quiz._id,
          assessmentCode: newCode,
          contentType: type,
          grade: grade ?? null,
          sequence
        });
      }

      for (const [key, value] of nextByKey.entries()) {
        await AssessmentCodeCounter.findOneAndUpdate(
          { _id: key },
          { $set: { value } },
          {
            upsert: true,
            new: true,
            setDefaultsOnInsert: true
          }
        );
      }

      return res.json({
        message: "Assessment code migration completed.",
        updated: updates.length,
        skipped,
        counters: Object.fromEntries(nextByKey),
        assessments: updates
      });
    } catch (error) {
      console.error(
        "POST /api/admin/migrate-assessment-codes error:",
        error
      );

      return res.status(500).json({
        message: "Could not migrate assessment codes."
      });
    }
  }
);

/* ------------------ ANNOUNCEMENT MODEL ------------------ */
const AnnouncementResponseSchema = new mongoose.Schema(
  {
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    response: {
      type: String,
      enum: ["accepted", "rejected"],
      required: true,
    },
    respondedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const AnnouncementSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 180,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 5000,
    },
    grade: {
      type: String,
      enum: ["grade8", "grade9", "grade10", "grade11", "grade12", "allGrades"],
      default: "allGrades",
      index: true,
    },
    category: {
      type: String,
      enum: ["general", "class", "quiz", "all"],
      default: "general",
      index: true,
    },
    isPublished: {
      type: Boolean,
      default: true,
      index: true,
    },
    sendToStudents: {
      type: Boolean,
      default: false,
    },
    urgentNotice: {
      type: Boolean,
      default: false,
    },
    meetingLink: {
      type: String,
      default: "",
      trim: true,
    },
    meetingDate: {
      type: String,
      default: "",
      trim: true,
    },
    meetingTime: {
      type: String,
      default: "",
      trim: true,
    },
    dueDate: {
      type: String,
      default: "",
      trim: true,
    },
    quizStatus: {
      type: String,
      default: "Open",
      trim: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    responses: [AnnouncementResponseSchema],
  },
  { timestamps: true }
);

AnnouncementSchema.index({ category: 1, grade: 1, isPublished: 1, createdAt: -1 });

const Announcement =
  mongoose.models.Announcement || mongoose.model("Announcement", AnnouncementSchema);

/* ------------------ ANNOUNCEMENT HELPERS ------------------ */
function normalizeAnnouncementGrade(value = "") {
  const v = String(value || "").trim();
  const allowed = ["grade8", "grade9", "grade10", "grade11", "grade12", "allGrades"];
  return allowed.includes(v) ? v : "allGrades";
}

function normalizeAnnouncementCategory(value = "") {
  const v = String(value || "").trim().toLowerCase();
  const allowed = ["general", "class", "quiz", "all"];
  return allowed.includes(v) ? v : "general";
}

function escapeRegex(value = "") {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function gradeToAnnouncementGrade(grade) {
  const n = Number(grade);
  if ([8, 9, 10, 11, 12].includes(n)) return `grade${n}`;
  return "allGrades";
}

function stripAnnouncementForUser(announcement, userId) {
  const obj = announcement.toObject ? announcement.toObject() : { ...announcement };
  const responses = Array.isArray(obj.responses) ? obj.responses : [];
  const found = responses.find((r) => String(r.student) === String(userId));
  obj.learnerResponse = found ? found.response : "pending";
  delete obj.responses;
  return obj;
}
/* =====================================================
   QUIZ RATINGS SYSTEM
   Paste into server.js
===================================================== */

/* ---------- Quiz Rating Model ---------- */
const QuizRatingSchema = new mongoose.Schema(
  {
    quizId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Quiz",
      required: true,
      index: true
    },

    learnerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },

    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5
    },

    comment: {
      type: String,
      default: "",
      trim: true,
      maxlength: 500
    }
  },
  { timestamps: true }
);

/* one learner = one rating per quiz */
QuizRatingSchema.index(
  { quizId: 1, learnerId: 1 },
  { unique: true }
);

const QuizRating =
  mongoose.models.QuizRating ||
  mongoose.model("QuizRating", QuizRatingSchema);


/* ---------- Helpers ---------- */
function cleanRatingNumber(value) {
  const n = Number(value);

  if (!Number.isInteger(n)) return null;
  if (n < 1 || n > 5) return null;

  return n;
}

function cleanRatingComment(value) {
  return String(value || "")
    .trim()
    .slice(0, 500);
}


/* =====================================================
   ROUTE 1: Save / Update Learner Rating
===================================================== */
app.post("/api/quizzes/:id/rate", authRequired, async (req, res) => {
  try {
    const quizId = req.params.id;

    if (!mongoose.Types.ObjectId.isValid(quizId)) {
      return res.status(400).json({
        message: "Invalid quiz id."
      });
    }

    const rating = cleanRatingNumber(req.body.rating);
    const comment = cleanRatingComment(req.body.comment);

    if (!rating) {
      return res.status(400).json({
        message: "Rating must be from 1 to 5."
      });
    }

    const quiz = await Quiz.findById(quizId).select("_id");

    if (!quiz) {
      return res.status(404).json({
        message: "Quiz not found."
      });
    }

    const saved = await QuizRating.findOneAndUpdate(
      {
        quizId: quizId,
        learnerId: req.user.userId
      },
      {
        $set: {
          rating: rating,
          comment: comment
        }
      },
      {
        new: true,
        upsert: true,
        setDefaultsOnInsert: true
      }
    );

    return res.json({
      message: "Rating saved successfully.",
      rating: {
        quizId: saved.quizId,
        learnerId: saved.learnerId,
        rating: saved.rating,
        comment: saved.comment,
        updatedAt: saved.updatedAt
      }
    });

  } catch (error) {
    console.error("POST /api/quizzes/:id/rate", error);

    return res.status(500).json({
      message: "Could not save rating."
    });
  }
});


/* =====================================================
   ROUTE 2: Single Quiz Rating Summary
===================================================== */
app.get("/api/quizzes/:id/rating", authRequired, async (req, res) => {
  try {
    const quizId = req.params.id;

    if (!mongoose.Types.ObjectId.isValid(quizId)) {
      return res.status(400).json({
        message: "Invalid quiz id."
      });
    }

    const quiz = await Quiz.findById(quizId).select("_id");

    if (!quiz) {
      return res.status(404).json({
        message: "Quiz not found."
      });
    }

    const stats = await QuizRating.aggregate([
      {
        $match: {
          quizId: new mongoose.Types.ObjectId(quizId)
        }
      },
      {
        $group: {
          _id: "$quizId",
          averageRating: { $avg: "$rating" },
          ratingsCount: { $sum: 1 }
        }
      }
    ]);

    const myRating = await QuizRating.findOne({
      quizId: quizId,
      learnerId: req.user.userId
    }).select("rating comment updatedAt");

    return res.json({
      quizId: quizId,

      averageRating:
        stats[0]?.averageRating
          ? Number(stats[0].averageRating.toFixed(1))
          : 0,

      ratingsCount:
        stats[0]?.ratingsCount || 0,

      myRating: myRating
        ? {
            rating: myRating.rating,
            comment: myRating.comment,
            updatedAt: myRating.updatedAt
          }
        : null
    });

  } catch (error) {
    console.error("GET /api/quizzes/:id/rating", error);

    return res.status(500).json({
      message: "Could not load rating."
    });
  }
});


/* =====================================================
   ROUTE 3: Many Quiz Ratings Summary
   Example:
   /api/quizzes/ratings/summary?ids=id1,id2,id3
===================================================== */
app.get("/api/quizzes/ratings/summary", authRequired, async (req, res) => {
  try {
    const idsRaw = String(req.query.ids || "").trim();

    if (!idsRaw) {
      return res.json({});
    }

    const ids = idsRaw
      .split(",")
      .map(x => x.trim())
      .filter(Boolean)
      .filter(id => mongoose.Types.ObjectId.isValid(id));

    if (!ids.length) {
      return res.json({});
    }

    const objectIds = ids.map(id =>
      new mongoose.Types.ObjectId(id)
    );

    const stats = await QuizRating.aggregate([
      {
        $match: {
          quizId: { $in: objectIds }
        }
      },
      {
        $group: {
          _id: "$quizId",
          averageRating: { $avg: "$rating" },
          ratingsCount: { $sum: 1 }
        }
      }
    ]);

    const output = {};

    for (const row of stats) {
      output[String(row._id)] = {
        averageRating: row.averageRating
          ? Number(row.averageRating.toFixed(1))
          : 0,

        ratingsCount: row.ratingsCount || 0
      };
    }

    for (const id of ids) {
      if (!output[id]) {
        output[id] = {
          averageRating: 0,
          ratingsCount: 0
        };
      }
    }

    return res.json(output);

  } catch (error) {
    console.error("GET /api/quizzes/ratings/summary", error);

    return res.status(500).json({
      message: "Could not load ratings."
    });
  }
});

/* ------------------ MICROSOFT OAUTH HELPERS ------------------ */
function makeMicrosoftOAuthState(nextPath = "") {
  return jwt.sign(
    {
      purpose: "microsoft_oauth",
      next: String(nextPath || "").slice(0, 1200),
    },
    process.env.JWT_SECRET,
    { expiresIn: "10m" }
  );
}

function readMicrosoftOAuthState(rawState) {
  try {
    const decoded = jwt.verify(String(rawState || ""), process.env.JWT_SECRET);
    if (decoded?.purpose !== "microsoft_oauth") return null;
    return decoded;
  } catch {
    return null;
  }
}

function microsoftLoginErrorRedirect(reason = "oauth_failed") {
  return (
    "https://practiceonline.co.za/login.html?microsoftError=" +
    encodeURIComponent(String(reason || "oauth_failed"))
  );
}

async function exchangeMicrosoftAuthorizationCode(code) {
  const body = new URLSearchParams({
    client_id: MICROSOFT_CLIENT_ID,
    client_secret: MICROSOFT_CLIENT_SECRET,
    code: String(code || ""),
    redirect_uri: MICROSOFT_CALLBACK_URL,
    grant_type: "authorization_code",
    scope: "openid profile email User.Read",
  });

  const response = await fetch(
    `${MICROSOFT_AUTHORITY}/oauth2/v2.0/token`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body,
    }
  );

  const data = await response.json().catch(() => ({}));

  if (!response.ok || !data.access_token) {
    console.error("Microsoft token exchange failed:", data);
    throw new Error(
      data?.error_description ||
      data?.error ||
      "Microsoft token exchange failed."
    );
  }

  return data;
}

async function fetchMicrosoftProfile(accessToken) {
  const response = await fetch(
    "https://graph.microsoft.com/v1.0/me?$select=id,displayName,givenName,surname,mail,userPrincipalName",
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      },
    }
  );

  const profile = await response.json().catch(() => ({}));

  if (!response.ok) {
    console.error("Microsoft profile request failed:", profile);
    throw new Error(
      profile?.error?.message ||
      "Could not load Microsoft profile."
    );
  }

  return profile;
}

async function findOrCreateMicrosoftUser(profile) {
  const email = String(
    profile?.mail ||
    profile?.userPrincipalName ||
    ""
  )
    .trim()
    .toLowerCase();

  if (!email || !isValidEmail(email)) {
    throw new Error(
      "Microsoft account did not provide a usable email address."
    );
  }

  let user = await findExistingUserByOAuthEmail(email);

  if (user) {
    /*
     * Same verified email = same Practice Online account.
     * Do not create another learner or send the learner through registration.
     */
    return prepareExistingOAuthUser(user);
  }

  // Only a genuinely new email reaches this branch.
  const learnerNumber = undefined;
  const displayName =
    cleanSpaces(profile?.displayName || "") ||
    email.split("@")[0];

  const microsoftUsername = await generateUniqueGoogleUsername(
    email,
    displayName
  );

  const firstName =
    cleanSpaces(profile?.givenName || "") ||
    displayName.split(/\\s+/)[0] ||
    "";

  const surname =
    cleanSpaces(profile?.surname || "") ||
    displayName.split(/\\s+/).slice(1).join(" ");

  user = await User.create({
    firstName,
    surname,
    fullName: displayName,
    username: microsoftUsername,
    email,
    emailVerified: true,
    role: "learner",
    accountType: "learner",
    onboardingCompleted: false,
    learnerNumber,
    studentNumber: null,
    profilePhoto: "",
    cellphone: "",
    grade: null,
    curriculum: "",
    trialActive: true,
    trialStartDate: new Date(),
    trialEndDate: addDays(new Date(), 7),
  });

  /*
   * Do NOT send the registration email yet.
   * This is only the temporary Microsoft OAuth account. The completed
   * registration notification is sent after learner onboarding succeeds.
   */

  return user;
}

/* ------------------ AUTH ROUTES ------------------ */
app.get(
  "/api/auth/google",
  passport.authenticate("google", {
    scope: ["profile", "email"],
    session: false,
  })
);

app.get(
  "/api/auth/google/callback",
  passport.authenticate("google", {
    session: false,
    failureRedirect: "https://practiceonline.co.za/login.html?googleError=1",
  }),
  async (req, res) => {
    const token = jwt.sign(
      { userId: req.user._id, role: req.user.role },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    res.redirect(
  `https://practiceonline.co.za/login.html?googleToken=${encodeURIComponent(token)}`
);
  }
);


app.get("/api/auth/microsoft", (req, res) => {
  if (!MICROSOFT_CLIENT_ID || !MICROSOFT_CLIENT_SECRET) {
    return res.redirect(
      microsoftLoginErrorRedirect("not_configured")
    );
  }

  const state = makeMicrosoftOAuthState(req.query.next || "");

  const params = new URLSearchParams({
    client_id: MICROSOFT_CLIENT_ID,
    response_type: "code",
    redirect_uri: MICROSOFT_CALLBACK_URL,
    response_mode: "query",
    scope: "openid profile email User.Read",
    state,
    prompt: "select_account",
  });

  return res.redirect(
    `${MICROSOFT_AUTHORITY}/oauth2/v2.0/authorize?${params.toString()}`
  );
});

app.get("/api/auth/microsoft/callback", async (req, res) => {
  try {
    if (req.query.error) {
      console.error(
        "Microsoft OAuth authorization error:",
        req.query.error,
        req.query.error_description || ""
      );

      return res.redirect(
        microsoftLoginErrorRedirect(
          req.query.error || "authorization_failed"
        )
      );
    }

    const state = readMicrosoftOAuthState(req.query.state);

    if (!state) {
      return res.redirect(
        microsoftLoginErrorRedirect("invalid_state")
      );
    }

    const code = String(req.query.code || "").trim();

    if (!code) {
      return res.redirect(
        microsoftLoginErrorRedirect("missing_code")
      );
    }

    const tokenData =
      await exchangeMicrosoftAuthorizationCode(code);

    const microsoftProfile =
      await fetchMicrosoftProfile(tokenData.access_token);

    const user =
      await findOrCreateMicrosoftUser(microsoftProfile);

    const token = jwt.sign(
      { userId: user._id, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    const redirect = new URL(
      "https://practiceonline.co.za/login.html"
    );

    redirect.searchParams.set("microsoftToken", token);

    if (state.next) {
      redirect.searchParams.set("next", state.next);
    }

    return res.redirect(redirect.toString());
  } catch (error) {
    console.error("Microsoft OAuth callback error:", error);

    return res.redirect(
      microsoftLoginErrorRedirect("server_error")
    );
  }
});

app.get("/api/auth/me", authRequired, async (req, res) => {
  try {
    const user = await User.findById(req.user.userId).select(
      "firstName surname fullName username email role grade curriculum accountType userCategory country onboardingCompleted studentNumber learnerNumber profileHeadline profilePhoto province district gender cellphone guardianCellphone schoolName currentMarkRange howDidYouHearAboutUs howDidYouHearAboutUsOther guestReasons otherReason guestMessage emailVerified phoneVerified subscriptionStatus paidUntil lastPaymentId premium premiumExpiresAt trialActive trialStartDate trialEndDate trialExpiredAt accessStatus trialDaysLeft"
    );
    if (!user) return res.status(404).json({ message: "User not found" });

    const now = new Date();
    let effectiveStatus = user.subscriptionStatus || "none";
    let effectivePaidUntil = user.paidUntil || null;

    if (
      (!effectivePaidUntil || new Date(effectivePaidUntil) <= now) &&
      user.premium &&
      user.premiumExpiresAt &&
      new Date(user.premiumExpiresAt) > now
    ) {
      effectiveStatus = "active";
      effectivePaidUntil = user.premiumExpiresAt;
    }

    return res.json({
      _id: user._id,
      firstName: user.firstName || "",
      surname: user.surname || "",
      fullName: user.fullName || "",
      username: user.username,
      email: user.email,
      role: user.role,
      grade: user.grade,
      curriculum: user.curriculum || "",
      accountType: user.accountType,
      userCategory: user.userCategory || "learner",
      country: user.country || "ZA",
      onboardingCompleted: user.onboardingCompleted === true && hasCompleteLearnerOnboardingProfile(user),
      learnerNumber: user.learnerNumber || user.studentNumber || "",
      studentNumber: user.studentNumber,
      profileHeadline: user.profileHeadline || "",
      profilePhoto: user.profilePhoto || "",
      province: user.province || "",
      district: user.district || "",
      gender: user.gender || "",
      cellphone: user.cellphone || "",
      guardianCellphone: user.guardianCellphone || "",
      schoolName: user.schoolName || "",
      currentMarkRange: user.currentMarkRange || "",
      guestReasons: Array.isArray(user.guestReasons) ? user.guestReasons : [],
      otherReason: user.otherReason || "",
      guestMessage: user.guestMessage || "",
      emailVerified: !!user.emailVerified,
      phoneVerified: !!user.phoneVerified,
      subscriptionStatus: effectiveStatus,
      paidUntil: effectivePaidUntil,
      lastPaymentId: user.lastPaymentId || "",
      trialActive: !!user.trialActive,
      trialStartDate: user.trialStartDate || null,
      trialEndDate: user.trialEndDate || null,
      accessStatus: user.accessStatus || "expired",
      trialDaysLeft: user.trialDaysLeft || 0,
    });
  } catch {
    return res.status(500).json({ message: "Server error" });
  }
});

// REGISTER
app.post("/api/register", registerLimiter, async (req, res) => {
  try {
    const {
      firstName,
      surname,
      fullName,
      username,
      email,
      grade,
      curriculum,
      password,
      accountType,
      userCategory,
      country,
      province,
      district,
      cellphone,
      guardianCellphone,
      guestReasons,
      otherReason,
      guestMessage,
      schoolName,
      currentMarkRange,
      howDidYouHearAboutUs,
      howDidYouHearAboutUsOther,
      gender,
    } = req.body;

    const cleanAccountType = String(accountType || "")
      .trim()
      .toLowerCase();

    const category = String(userCategory ?? "learner").trim().toLowerCase();
    const countryCode = String(country || "ZA").trim().toUpperCase();
    if (!categoryValues.includes(category) || !/^[A-Z]{2}$/.test(countryCode)) return res.status(400).json({message:"Select a valid user category and country."});
    const nonLearner = category !== "learner";
    const org = ["school", "organization"].includes(category);
    if (nonLearner && cleanAccountType !== "learner") return res.status(400).json({message:"Invalid account type for this category."});
    const cleanUsername = cleanSpaces(username || "");
    const cleanEmail = String(email || "")
      .trim()
      .toLowerCase();
    const cleanFirstName = cleanSpaces(firstName || "");
    const cleanSurname = cleanSpaces(surname || "");
    const cleanFullName =
      cleanSpaces(fullName || "") ||
      cleanSpaces(`${cleanFirstName} ${cleanSurname}`);
    const cleanCurriculum = String(curriculum || "")
      .trim()
      .toUpperCase();
    const cleanCellphone = String(cellphone || "")
      .replace(/\s+/g, "")
      .trim();
    const cleanGuardianCellphone = String(guardianCellphone || "")
      .replace(/\s+/g, "")
      .trim();

    const cleanHowDidYouHearAboutUs = String(howDidYouHearAboutUs || "")
      .trim()
      .toLowerCase();

    const cleanHowDidYouHearAboutUsOther = String(
      howDidYouHearAboutUsOther || ""
    ).trim();

    if (!cleanUsername || !cleanEmail || !password || !cleanAccountType) {
      return res.status(400).json({
        message: "Username, email, password, and account type are required.",
      });
    }

    if (!["learner", "practice", "guest"].includes(cleanAccountType)) {
      return res.status(400).json({
        message: "Invalid account type.",
      });
    }

    if (org ? !cleanFullName : (!cleanFirstName || !cleanSurname)) {
      return res.status(400).json({
        message: "First name and surname are required.",
      });
    }

    if (!isValidEmail(cleanEmail)) {
      return res.status(400).json({
        message: "Please enter a valid email address.",
      });
    }

    const strongPasswordRegex =
      /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;

    if (!strongPasswordRegex.test(String(password))) {
      return res.status(400).json({
        message:
          "Password must be at least 8 characters and include uppercase, lowercase, number, and special character.",
      });
    }

    if (!/^\+[1-9][0-9]{6,14}$/.test(cleanCellphone)) {
      return res.status(400).json({
        message:
          "Please enter a valid international contact number.",
      });
    }

    let gradeNum = null;

    if (
      !nonLearner && (cleanAccountType === "learner" ||
      cleanAccountType === "practice")
    ) {
      if (grade === undefined || grade === null || grade === "") {
        return res.status(400).json({
          message: "Grade is required for learner and practice accounts.",
        });
      }

      gradeNum = Number(grade);

      if (
        !Number.isInteger(gradeNum) ||
        gradeNum < 8 ||
        gradeNum > 12
      ) {
        return res.status(400).json({
          message: "Grade must be between 8 and 12.",
        });
      }

      if (!["CAPS", "IEB"].includes(cleanCurriculum)) {
        return res.status(400).json({
          message: "Curriculum must be CAPS or IEB.",
        });
      }
    }

    if (
      !nonLearner && cleanAccountType === "learner" &&
      cleanGuardianCellphone &&
      !/^\+[1-9][0-9]{6,14}$/.test(cleanGuardianCellphone)
    ) {
      return res.status(400).json({
        message:
          "Please enter a valid international guardian contact number.",
      });
    }

    const allowedHowHeard = [
      "tiktok",
      "facebook",
      "referral",
      "family_friends",
      "google_search",
      "whatsapp",
      "school_teacher",
      "other",
    ];

    if (cleanAccountType === "learner") {
      if (!cleanHowDidYouHearAboutUs) {
        return res.status(400).json({
          message: "Please tell us how you heard about Practice Online.",
        });
      }

      if (!allowedHowHeard.includes(cleanHowDidYouHearAboutUs)) {
        return res.status(400).json({
          message: "Invalid referral source.",
        });
      }

      if (
        cleanHowDidYouHearAboutUs === "other" &&
        !cleanHowDidYouHearAboutUsOther
      ) {
        return res.status(400).json({
          message: "Please specify how you heard about Practice Online.",
        });
      }
    }

    const cleanGuestReasons = Array.isArray(guestReasons)
      ? [...new Set(guestReasons.map((value) => String(value || "").trim()).filter(Boolean))]
      : [];

    const cleanProvince = cleanSpaces(province || "");
    const cleanDistrict = cleanSpaces(district || "");
    const cleanOtherReason = cleanSpaces(otherReason || "");
    const cleanGuestMessage = cleanSpaces(guestMessage || "");

    if (cleanAccountType === "guest") {
      if (!cleanProvince || !cleanDistrict) {
        return res.status(400).json({
          message: "Province and district are required.",
        });
      }

      if (!cleanGuestReasons.length) {
        return res.status(400).json({
          message: "Please select at least one reason.",
        });
      }

      if (
        cleanGuestReasons.includes("other") &&
        !cleanOtherReason
      ) {
        return res.status(400).json({
          message: "Please specify the other reason.",
        });
      }

      if (cleanOtherReason.length > 120) {
        return res.status(400).json({
          message: "Other reason cannot exceed 120 characters.",
        });
      }

      if (cleanGuestMessage.length > 255) {
        return res.status(400).json({
          message: "Guest message cannot exceed 255 characters.",
        });
      }
    }

    const existingUser = await User.findOne({
      $or: [
        { email: cleanEmail },
        { username: cleanUsername },
      ],
    }).select("email username");

    if (existingUser) {
      if (existingUser.email === cleanEmail) {
        return res.status(409).json({
          message: "Email already registered.",
        });
      }

      return res.status(409).json({
        message: "Username already taken.",
      });
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const learnerNumber =
      !nonLearner && (cleanAccountType === "learner" || cleanAccountType === "practice")
        ? await generateUniqueLearnerNumber(cleanAccountType)
        : undefined;

    const rawVerifyToken = makeVerifyToken();
    const verifyTokenHash = hashToken(rawVerifyToken);
    const verifyTokenExpiresAt = new Date(
      Date.now() + 24 * 60 * 60 * 1000
    );

    const now = new Date();
    const trialDays = 7;

    const user = await User.create({
      firstName: cleanFirstName,
      surname: cleanSurname,
      fullName: cleanFullName,
      username: cleanUsername,
      email: cleanEmail,
      passwordHash,
      role: "learner",

      // Save exactly the account type selected on register.html.
      accountType: cleanAccountType,
      userCategory: category,
      country: countryCode,
      onboardingCompleted: true,

      learnerNumber,
      studentNumber: null,
      grade: gradeNum,
      curriculum:
        !nonLearner && (cleanAccountType === "learner" || cleanAccountType === "practice")
          ? cleanCurriculum
          : "",
      enrollmentStatus:
        !nonLearner && cleanAccountType === "learner"
          ? "pending"
          : "not_required",

      guestReasons:
        cleanAccountType === "guest"
          ? cleanGuestReasons
          : [],
      otherReason:
        cleanAccountType === "guest"
          ? cleanOtherReason
          : "",
      guestMessage:
        cleanAccountType === "guest"
          ? cleanGuestMessage
          : "",

      schoolName:
        cleanAccountType === "learner"
          ? cleanSpaces(schoolName || "")
          : "",
      currentMarkRange:
        cleanAccountType === "learner"
          ? String(currentMarkRange || "").trim()
          : "",
      howDidYouHearAboutUs:
        cleanAccountType === "learner"
          ? cleanHowDidYouHearAboutUs
          : "",
      howDidYouHearAboutUsOther:
        cleanAccountType === "learner" &&
        cleanHowDidYouHearAboutUs === "other"
          ? cleanHowDidYouHearAboutUsOther
          : "",

      profileHeadline: "",
      profilePhoto: "",
      province: cleanProvince,
      district: cleanDistrict,
      gender:
        cleanAccountType === "guest"
          ? ""
          : String(gender || "").trim(),
      cellphone: cleanCellphone,
      guardianCellphone:
        cleanAccountType === "learner"
          ? cleanGuardianCellphone
          : "",

      phoneVerified: false,
      emailVerified: false,
      verifyTokenHash,
      verifyTokenExpiresAt,
      trialActive: true,
      trialStartDate: now,
      trialEndDate: addDays(now, trialDays),
    });

    if (user.accountType === "learner" && user.schoolName) {
      try {
        await ensureSchoolDirectoryEntry({
          name: user.schoolName,
          province: user.province,
          district: user.district,
          source: "registration",
        });
      } catch (schoolDirectoryError) {
        console.error(
          "School directory registration upsert failed:",
          schoolDirectoryError.message
        );
      }
    }

    const verifyUrl = `${APP_URL}/verify-email.html?token=${encodeURIComponent(
      rawVerifyToken
    )}&email=${encodeURIComponent(user.email)}`;

    setImmediate(async () => {
      try {
        await sendNewRegistrationNotification(user, "Registration form");
      } catch (notificationError) {
        console.error(
          "New registration support notification failed:",
          notificationError.message
        );
      }
    });

    try {
      const displayName = user.fullName || user.username || "there";

      const verifyButtonHtml = `
        <p style="margin:20px 0;">
          <a
            href="${escapeEmailHtml(verifyUrl)}"
            target="_blank"
            style="
              display:inline-block;
              padding:12px 24px;
              background:#1b1648;
              color:#ffffff;
              text-decoration:none;
              border-radius:6px;
              font-weight:bold;
              font-size:14px;
            "
          >
            Verify Email Address
          </a>
        </p>
      `;

      let accountMessageHtml = "";
      let accountMessageText = "";

      if (nonLearner) {
        accountMessageHtml = "<p>Your account has been created successfully. Verify your email to get started.</p>";
        accountMessageText = "Your account has been created successfully. Verify your email to get started.";
      } else if (user.accountType === "learner") {
        accountMessageHtml = `
          <p>Your learner number is: <strong>${user.learnerNumber}</strong></p>
          <p>Your Learner Account has been created successfully.</p>
          <p>We are excited to be part of your academic journey and are committed to helping you achieve your goals and reach greater heights in your studies.</p>
          <p>You may now enroll for classes and begin accessing the opportunities available through Practice Online.</p>
        `;

        accountMessageText = `
Your learner number is: ${user.learnerNumber}

Your Learner Account has been created successfully.

We are excited to be part of your academic journey and are committed to helping you achieve your goals and reach greater heights in your studies.

You may now enroll for classes and begin accessing the opportunities available through Practice Online.
        `;
      } else if (user.accountType === "practice") {
        accountMessageHtml = `
          <p>Your practice number is: <strong>${user.learnerNumber}</strong></p>
          <p>Your Practice Account has been created successfully.</p>
          <p>You now have access to practice quizzes, assignments, challenges, announcements and learning content.</p>
          <p>We are committed to helping you build confidence, strengthen your skills and reach greater heights through continuous learning and practice.</p>
        `;

        accountMessageText = `
Your practice number is: ${user.learnerNumber}

Your Practice Account has been created successfully.

You now have access to practice quizzes, assignments, challenges, announcements and learning content.

We are committed to helping you build confidence, strengthen your skills and reach greater heights through continuous learning and practice.
        `;
      } else if (user.accountType === "guest") {
        accountMessageHtml = `
          <p>Your Guest Account has been created successfully.</p>
          <p>Thank you for choosing Practice Online.</p>
          <p>Whether you are exploring opportunities, seeking information, looking for collaboration, or learning more about our services, we are delighted to have you with us.</p>
          <p>Our team is committed to supporting you and helping you discover how Practice Online can assist you in reaching greater heights.</p>
        `;

        accountMessageText = `
Your Guest Account has been created successfully.

Thank you for choosing Practice Online.

Whether you are exploring opportunities, seeking information, looking for collaboration, or learning more about our services, we are delighted to have you with us.

Our team is committed to supporting you and helping you discover how Practice Online can assist you in reaching greater heights.
        `;
      }

      await sendEmail({
        to: user.email,
        subject: "Practice Online | Verify your email address",
        text: `Hi ${displayName},

Welcome to Practice Online.

Please verify your email address here:

${verifyUrl}

${accountMessageText}

This verification link expires in 24 hours.

Practice Online Team`,
        html: `
          <div style="font-family:Arial,sans-serif;line-height:1.7;">
            <p>Hi ${escapeEmailHtml(displayName)},</p>
            <p>Welcome to <strong>Practice Online</strong>.</p>
            ${verifyButtonHtml}
            ${accountMessageHtml}
            <p>Please verify your email address by clicking the button above.</p>
            <p>This verification link expires in 24 hours.</p>
            <p>
              Kind Regards,<br>
              <strong>Practice Online Team</strong>
            </p>
          </div>
        `,
      });

      console.log(
        "Verification email sent successfully to:",
        user.email
      );
    } catch (emailErr) {
      // The account remains created even if the email provider is temporarily unavailable.
      console.error("Verification email failed:", emailErr);
    }

    return res.status(201).json({
      message: "Account created successfully.",
      accountType: user.accountType,
      learnerNumber: user.learnerNumber || null,
    });
  } catch (err) {
    console.error("Register error:", err);

    if (err?.code === 11000) {
      const duplicateField = Object.keys(err.keyPattern || {})[0];

      if (duplicateField === "email") {
        return res.status(409).json({
          message: "Email already registered.",
        });
      }

      if (duplicateField === "username") {
        return res.status(409).json({
          message: "Username already taken.",
        });
      }

      if (duplicateField === "learnerNumber") {
        return res.status(409).json({
          message: "Could not create a unique account number. Please try again.",
        });
      }
    }

    if (err?.name === "ValidationError") {
      const firstValidationError = Object.values(err.errors || {})[0];
      return res.status(400).json({
        message:
          firstValidationError?.message ||
          err.message ||
          "Invalid registration information.",
      });
    }

    return res.status(500).json({
      message: "Server error. Please try again.",
    });
  }
});

// VERIFY EMAIL
app.post("/api/verify-email", async (req, res) => {
  try {
    const { email, token } = req.body;

    if (!email || !token) {
      return res.status(400).json({ message: "Email and token are required." });
    }

    const cleanEmail = String(email || "").trim().toLowerCase();
    const tokenHash = hashToken(String(token || "").trim());

    const user = await User.findOne({ email: cleanEmail });
    if (!user) {
      return res.status(400).json({ message: "Invalid or expired verification link." });
    }

    const isExpired =
      !user.verifyTokenExpiresAt || user.verifyTokenExpiresAt.getTime() < Date.now();

    const isMatch =
      user.verifyTokenHash && String(user.verifyTokenHash) === String(tokenHash);

    if (!isMatch || isExpired) {
      return res.status(400).json({ message: "Invalid or expired verification link." });
    }

    user.emailVerified = true;
    user.verifyTokenHash = null;
    user.verifyTokenExpiresAt = null;
    await user.save();

    queueCategoryWelcome(user);
    return res.json({ message: "Email verified successfully. You can login now." });
  } catch (err) {
    console.error("Verify email error:", err.message);
    return res.status(500).json({ message: "Server error." });
  }
});

// RESEND VERIFICATION EMAIL
app.post("/api/resend-verification-email", async (req, res) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({ message: "Email is required." });
    }

    const cleanEmail = String(email || "").trim().toLowerCase();
    const user = await User.findOne({ email: cleanEmail });

    if (!user) {
      return res.json({ message: "If the email exists, a verification email has been sent." });
    }

    if (user.emailVerified) {
      return res.json({ message: "This email is already verified." });
    }

    const rawVerifyToken = makeVerifyToken();
    user.verifyTokenHash = hashToken(rawVerifyToken);
    user.verifyTokenExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await user.save();

    const verifyUrl = `${APP_URL}/verify-email.html?token=${encodeURIComponent(
      rawVerifyToken
    )}&email=${encodeURIComponent(user.email)}`;

    await sendEmail({
      to: user.email,
      subject: "Practice Online | Verify your email address",
      text: `Dear ${user.username},\n\nPlease verify your email address using the link below. The link expires in 24 hours.\n\n${verifyUrl}\n\nKind regards,\nPractice Online Team`,
      html: `
        <div style="font-family:Arial,sans-serif; line-height:1.6;">
          <p>Dear ${escapeEmailHtml(user.username)},</p>
          <p>Please verify your email address by clicking the link below:</p>
          <p><a href="${escapeEmailHtml(verifyUrl)}" target="_blank">Verify Email</a></p>
          <p>This link expires in 24 hours.</p>
          <p>Regards,<br/>Practice Online Team</p>
        </div>
      `,
    });

    return res.json({ message: "If the email exists, a verification email has been sent." });
  } catch (err) {
    console.error("Resend verification error:", err.message);
    return res.status(500).json({ message: "Server error." });
  }
});
// LOGIN
app.post("/api/login", loginLimiter, async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      return res.status(400).json({ message: "Email and password are required." });
    }

    const cleanEmail = String(email).toLowerCase().trim();
    const user = await User.findOne({ email: cleanEmail });

    if (!user) return res.status(401).json({ message: "Invalid email or password." });

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) return res.status(401).json({ message: "Invalid email or password." });

    if (!user.emailVerified) {
      return res.status(403).json({
        message: "Please verify your email address before logging in.",
      });
    }

    const token = jwt.sign(
      { userId: user._id, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );

    const now = new Date();
    let effectiveStatus = user.subscriptionStatus || "none";
    let effectivePaidUntil = user.paidUntil || null;

    if (
      (!effectivePaidUntil || new Date(effectivePaidUntil) <= now) &&
      user.premium &&
      user.premiumExpiresAt &&
      new Date(user.premiumExpiresAt) > now
    ) {
      effectiveStatus = "active";
      effectivePaidUntil = user.premiumExpiresAt;
    }

    queueCategoryWelcome(user);
    return res.json({
      message: "Login successful",
      token,
      user: {
        fullName: user.fullName || "",
        username: user.username,
        email: user.email,
        role: user.role,
        accountType: user.accountType,
        userCategory: user.userCategory || "learner",
        country: user.country || "ZA",
        learnerNumber: user.learnerNumber || "",
        studentNumber: user.studentNumber,
        grade: user.grade,
        profileHeadline: user.profileHeadline || "",
        profilePhoto: user.profilePhoto || "",
        province: user.province || "",
        district: user.district || "",
        gender: user.gender || "",
        cellphone: user.cellphone || "",
        guardianCellphone: user.guardianCellphone || "",
        emailVerified: !!user.emailVerified,
        subscriptionStatus: effectiveStatus,
        paidUntil: effectivePaidUntil,
        lastPaymentId: user.lastPaymentId || "",
        trialActive: !!user.trialActive,
        trialStartDate: user.trialStartDate || null,
        trialEndDate: user.trialEndDate || null,
        accessStatus: user.accessStatus || "expired",
        trialDaysLeft: user.trialDaysLeft || 0,
      },
    });
  } catch (err) {
    console.error("Login error:", err.message);
    return res.status(500).json({ message: "Server error. Please try again." });
  }
});

/* ------------------ PROFILE ROUTES ------------------ */

app.get("/api/profile/me", authRequired, async (req, res) => {
  try {
    /*
     * IMPORTANT:
     * toPublicProfile() calculates the effective onboarding state from
     * onboardingCompleted + grade + curriculum + cellphone.
     *
     * Do not project those fields away here. If they are missing,
     * a fully registered Google/Microsoft learner is incorrectly returned
     * as onboardingCompleted:false and the learner hub redirects them back
     * to register.html in a loop.
     */
    const user = await User.findById(req.user.userId).select(
      [
        "firstName",
        "surname",
        "fullName",
        "username",
        "email",
        "grade",
        "curriculum",
        "accountType",
        "userCategory",
        "country",
        "role",
        "onboardingCompleted",
        "learnerNumber",
        "studentNumber",
        "profileHeadline",
        "profilePhoto",
        "province",
        "district",
        "gender",
        "cellphone",
        "guardianCellphone",
        "schoolName",
        "currentMarkRange",
        "howDidYouHearAboutUs",
        "howDidYouHearAboutUsOther",
        "guestReasons",
        "otherReason",
        "guestMessage",
        "emailVerified",
        "phoneVerified",
        "createdAt",
      ].join(" ")
    );

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    return res.json(toPublicProfile(user));
  } catch (error) {
    console.error("GET /api/profile/me error:", error.message);
    return res.status(500).json({ message: "Failed to load profile" });
  }
});

app.patch("/api/profile/me", authRequired, async (req, res) => {
  try {
    const {
      firstName,
      surname,
      fullName,
      username,
      email,
      grade,
      curriculum,
      accountType,
      userCategory,
      country,
      profileHeadline,
      province,
      district,
      gender,
      cellphone,
      guardianCellphone,
      schoolName,
      currentMarkRange,
      howDidYouHearAboutUs,
      howDidYouHearAboutUsOther,
      guestReasons,
      otherReason,
      guestMessage,
    } = req.body;

    const user = await User.findById(req.user.userId);
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const wasOnboardingCompleted = user.onboardingCompleted === true;
    if (wasOnboardingCompleted) {
      const lockedFields = { firstName, surname, fullName, grade };
      for (const [key, value] of Object.entries(lockedFields)) {
        if (value !== undefined && String(value ?? "").trim() !== String(user[key] ?? "").trim()) {
          return res.status(400).json({ message: "First name, surname and grade cannot be changed here. Please contact Support." });
        }
      }
    }
    if (wasOnboardingCompleted && accountType !== undefined && String(accountType).trim().toLowerCase() !== user.accountType) {
      return res.status(400).json({ message: "Contact support to change your account type." });
    }
    if (typeof email === "string" && email.trim().toLowerCase() !== user.email) {
      return res.status(400).json({ message: "Email changes require separate verification. Contact support." });
    }
    const originalCellphone = user.cellphone;
    if (userCategory !== undefined) {
      const category = String(userCategory).trim().toLowerCase();
      if (!categoryValues.includes(category)) return res.status(400).json({message:"Invalid user category."});
      if (wasOnboardingCompleted && category !== (user.userCategory || "learner")) return res.status(400).json({message:"Contact support to change your user category."});
      user.userCategory = category;
    }
    if (country !== undefined) {
      const code = String(country).trim().toUpperCase();
      if (!/^[A-Z]{2}$/.test(code)) return res.status(400).json({message:"Select a valid country."});
      user.country = code;
    }
    const nonLearner = isNonLearnerCategory(user);

    /*
     * Role is never changed by learner onboarding.
     * Only supported account types may be selected.
     */
    if (accountType !== undefined) {
      const normalizedType = String(accountType || "").trim().toLowerCase();

      if (!["learner", "practice", "guest"].includes(normalizedType)) {
        return res.status(400).json({ message: "Invalid account type." });
      }

      user.accountType = normalizedType;
    }

    if (typeof firstName === "string") {
      user.firstName = cleanSpaces(firstName);
    }

    if (typeof surname === "string") {
      user.surname = cleanSpaces(surname);
    }

    if (typeof fullName === "string") {
      user.fullName = cleanSpaces(fullName);
    } else if (
      typeof firstName === "string" ||
      typeof surname === "string"
    ) {
      user.fullName = cleanSpaces(
        `${user.firstName || ""} ${user.surname || ""}`
      );
    }

    if (typeof username === "string") {
      const newUsername = cleanSpaces(username);

      if (!newUsername) {
        return res.status(400).json({ message: "Username is required." });
      }

      const existingUsername = await User.findOne({
        _id: { $ne: user._id },
        username: newUsername,
      }).select("_id");

      if (existingUsername) {
        return res.status(400).json({ message: "Username is already in use." });
      }

      user.username = newUsername;
    }

    if (typeof email === "string") {
      const newEmail = String(email).trim().toLowerCase();

      if (!isValidEmail(newEmail)) {
        return res.status(400).json({
          message: "Please enter a valid email address.",
        });
      }

      const existingEmail = await User.findOne({
        _id: { $ne: user._id },
        email: newEmail,
      }).select("_id");

      if (existingEmail) {
        return res.status(400).json({ message: "Email is already in use." });
      }

      user.email = newEmail;
    }

    if (typeof profileHeadline === "string") {
      user.profileHeadline = cleanSpaces(profileHeadline);
    }

    if (typeof province === "string") {
      user.province = cleanSpaces(province);
    }

    if (typeof district === "string") {
      user.district = cleanSpaces(district);
    }

    if (typeof gender === "string") {
      const normalizedGender = String(gender || "").trim().toLowerCase();
      const validGenders = [
        "",
        "female",
        "male",
        "prefer_not_to_say",
        "other",
      ];

      if (!validGenders.includes(normalizedGender)) {
        return res.status(400).json({ message: "Invalid gender selection." });
      }

      user.gender = normalizedGender;
    }

    if (typeof cellphone === "string") {
      const cleanCellphone = String(cellphone || "")
        .replace(/\s+/g, "")
        .trim();

      if (
        cleanCellphone &&
        !/^\+[1-9][0-9]{6,14}$/.test(cleanCellphone)
      ) {
        return res.status(400).json({
          message:
            "Please enter a valid international contact number.",
        });
      }

      user.cellphone = cleanCellphone;
    }

    if (typeof guardianCellphone === "string") {
      const cleanGuardian = String(guardianCellphone || "")
        .replace(/\s+/g, "")
        .trim();

      if (
        cleanGuardian &&
        !/^\+[1-9][0-9]{6,14}$/.test(cleanGuardian)
      ) {
        return res.status(400).json({
          message:
            "Please enter a valid international guardian contact number.",
        });
      }

      user.guardianCellphone = cleanGuardian;
    }

    if (typeof schoolName === "string") {
      user.schoolName = cleanSpaces(schoolName);
    }

    if (typeof currentMarkRange === "string") {
      const markRange = String(currentMarkRange || "").trim();
      const validMarkRanges = [
        "",
        "0-29",
        "30-39",
        "40-49",
        "50-59",
        "60-69",
        "70-79",
        "80-100",
      ];

      if (!validMarkRanges.includes(markRange)) {
        return res.status(400).json({ message: "Invalid current mark range." });
      }

      user.currentMarkRange = markRange;
    }

    if (typeof howDidYouHearAboutUs === "string") {
      const heard = String(howDidYouHearAboutUs || "").trim().toLowerCase();
      const validHowHeard = [
        "",
        "tiktok",
        "facebook",
        "referral",
        "family_friends",
        "google_search",
        "whatsapp",
        "school_teacher",
        "other",
      ];

      if (!validHowHeard.includes(heard)) {
        return res.status(400).json({ message: "Invalid referral source." });
      }

      user.howDidYouHearAboutUs = heard;
    }

    if (typeof howDidYouHearAboutUsOther === "string") {
      user.howDidYouHearAboutUsOther =
        String(user.howDidYouHearAboutUs || "").trim().toLowerCase() === "other"
          ? String(howDidYouHearAboutUsOther || "").trim()
          : "";
    }

    if (
      String(user.accountType || "").toLowerCase() === "learner" &&
      String(user.howDidYouHearAboutUs || "").toLowerCase() === "other" &&
      !String(user.howDidYouHearAboutUsOther || "").trim()
    ) {
      return res.status(400).json({
        message: "Please specify how you heard about Practice Online.",
      });
    }

    if (Array.isArray(guestReasons)) {
      user.guestReasons = guestReasons
        .map((item) => String(item || "").trim())
        .filter(Boolean);
    }

    if (typeof otherReason === "string") {
      user.otherReason = cleanSpaces(otherReason);
    }

    if (typeof guestMessage === "string") {
      user.guestMessage = cleanSpaces(guestMessage);
    }

    const learnerLike =
      !nonLearner && (user.accountType === "learner" ||
      user.accountType === "practice");

    if (learnerLike) {
      if ((grade ?? user.grade) === null || (grade ?? user.grade) === undefined || (grade ?? user.grade) === "") {
        return res.status(400).json({
          message: "Please select your grade.",
        });
      }

      const parsedGrade = Number(grade === undefined ? user.grade : grade);

      if (
        !Number.isInteger(parsedGrade) ||
        parsedGrade < 8 ||
        parsedGrade > 12
      ) {
        return res.status(400).json({
          message: "Grade must be between 8 and 12.",
        });
      }

      user.grade = parsedGrade;

      const normalizedCurriculum = String((curriculum === undefined ? user.curriculum : curriculum) || "")
        .trim()
        .toUpperCase();

      if (!["CAPS", "IEB"].includes(normalizedCurriculum)) {
        return res.status(400).json({
          message: "Please select your curriculum: CAPS or IEB.",
        });
      }

      user.curriculum = normalizedCurriculum;

      if (!String(user.cellphone || "").trim()) {
        return res.status(400).json({
          message: "Please enter your cellphone number.",
        });
      }

      user.guestReasons = [];
      user.otherReason = "";
      user.guestMessage = "";

      if (user.accountType === "practice") {
        user.guardianCellphone = "";
        user.schoolName = "";
        user.currentMarkRange = "";
        user.enrollmentStatus = "not_required";
      } else if (
        !user.enrollmentStatus ||
        user.enrollmentStatus === "not_required"
      ) {
        user.enrollmentStatus = "pending";
      }
    }

    if (user.accountType === "guest") {
      user.grade = null;
      user.curriculum = "";
      user.gender = "";
      user.guardianCellphone = "";
      user.schoolName = "";
      user.currentMarkRange = "";
      user.enrollmentStatus = "not_required";

      if (!String(user.province || "").trim()) {
        return res.status(400).json({
          message: "Province is required for guest accounts.",
        });
      }

      if (!String(user.district || "").trim()) {
        return res.status(400).json({
          message: "District is required for guest accounts.",
        });
      }

      if (
        !Array.isArray(user.guestReasons) ||
        user.guestReasons.length === 0
      ) {
        return res.status(400).json({
          message: "Please select at least one reason for visiting.",
        });
      }

      if (
        user.guestReasons.includes("other") &&
        !String(user.otherReason || "").trim()
      ) {
        return res.status(400).json({
          message: "Please specify your reason for visiting.",
        });
      }
    }

    /*
     * Reaching this point means all account-type-specific onboarding
     * validation has passed. Mark the guided setup as completed only now.
     */
    if (nonLearner) {
      if (["school","organization"].includes(user.userCategory) ? !String(user.fullName || "").trim() : (!user.firstName || !user.surname)) return res.status(400).json({message:"Please enter your name."});
      if (!String(user.cellphone || "").trim() || !String(user.howDidYouHearAboutUs || "").trim()) return res.status(400).json({message:"Contact number and referral source are required."});
      user.grade = null; user.curriculum = ""; user.gender = ""; user.guardianCellphone = ""; user.schoolName = ""; user.currentMarkRange = ""; user.enrollmentStatus = "not_required";
      if (!wasOnboardingCompleted) { user.learnerNumber = undefined; user.studentNumber = null; }
    } else if (learnerLike && !user.learnerNumber) {
      user.learnerNumber = await generateUniqueLearnerNumber(user.accountType);
    }
    user.onboardingCompleted = true;

    if (user.cellphone !== originalCellphone) {
      user.phoneVerified = false;
      user.phoneVerifiedAt = null;
      user.phoneOtpHash = null;
      user.phoneOtpExpiresAt = null;
    }
    await user.save();
    queueCategoryWelcome(user);
    if (!wasOnboardingCompleted && !nonLearner && user.accountType === "learner" && user.emailVerified) {
      sendEmail({to:user.email,subject:"Welcome to Practice Online",text:`Hi ${user.fullName || user.username},\nWelcome to Practice Online. Your Learner Number is ${user.learnerNumber}.\nPractice Online Team`}).catch(error=>console.error("OAuth learner welcome failed:",error.message));
    }

    if (user.accountType === "learner" && user.schoolName) {
      try {
        await ensureSchoolDirectoryEntry({
          name: user.schoolName,
          province: user.province,
          district: user.district,
          source: wasOnboardingCompleted ? "existing_user" : "oauth",
        });
      } catch (schoolDirectoryError) {
        console.error(
          "School directory profile upsert failed:",
          schoolDirectoryError.message
        );
      }
    }

    /*
     * Google/Microsoft OAuth accounts are created as temporary learner records
     * before onboarding is complete. No registration email is sent at that
     * temporary stage. Send ONE notification only after all required learner
     * details have been saved successfully.
     *
     * This also prevents incomplete notifications showing:
     *   Grade: Not applicable
     *   Curriculum: Not provided
     *   Cellphone: Not provided
     *   How did you hear about us?: Not provided
     */
    if (
      !wasOnboardingCompleted &&
      user.accountType === "learner"
    ) {
      setImmediate(async () => {
        try {
          await sendNewRegistrationNotification(
            user,
            "OAuth registration completed"
          );
        } catch (notificationError) {
          console.error(
            "OAuth completed registration notification failed:",
            notificationError.message
          );
        }
      });
    }

    return res.json({
      message: "Profile updated successfully.",
      user: toPublicProfile(user),
    });
  } catch (error) {
    console.error("PATCH /api/profile/me error:", error);

    if (error?.code === 11000) {
      const field = Object.keys(error.keyPattern || {})[0] || "value";
      return res.status(400).json({
        message: `${field} is already in use.`,
      });
    }

    if (error?.name === "ValidationError") return res.status(400).json({ message: "Please check your profile details." });
    return res.status(500).json({ message: "Failed to update profile" });
  }
});


/* ------------------ SELF-SERVICE ACCOUNT DELETION ------------------ */
const AccountDeletionNotice = mongoose.models.AccountDeletionNotice || mongoose.model("AccountDeletionNotice", new mongoose.Schema({
  recipient: { type: String, required: true },
  subject: { type: String, required: true },
  body: { type: String, required: true },
  nextAttemptAt: { type: Date, default: Date.now, index: true },
  lockedUntil: { type: Date, default: null },
  attempts: { type: Number, default: 0 }
}, { timestamps: true }));

const deletionLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, keyGenerator: req => String(req.user.userId), standardHeaders: true, legacyHeaders: false });
const deletionFields = "+accountDeletionCodeHash +accountDeletionExpiresAt +accountDeletionAttempts +accountDeletionSentAt +accountDeletionEmail";
function deletionHash(userId, email, code) {
  return crypto.createHmac("sha256", process.env.JWT_SECRET).update(JSON.stringify(["account-deletion", String(userId), email, code])).digest("hex");
}
// Payment history alone must not prevent self-service account deletion.
// Keep financial records and provider subscription/receipt records for reconciliation.
async function deletionNeedsReview(user, session = null) {
  const external = await POExternalSubscription.findById(user._id).session(session).lean();
  if (external && ["active","pending"].includes(external.state)) return "Cancel automatic renewal or resolve the pending payment before deleting your account.";
  const recurring = await PORecurring.findById(user._id).session(session).lean();
  if (recurring && recurring.state !== "cancelled") {
    return recurring.state === "pending"
      ? "A subscription checkout is still pending. Contact support to resolve it before deleting your account."
      : "Cancel automatic renewal before deleting your account.";
  }
  if (user.enrollmentStatus === "enrolled") return "Contact support to review your enrolment before deleting your account.";
  // Old sandbox once-off checkouts cannot charge real funds. Unresolved real
  // payment requests must be reconciled before account removal.
  const pending = await Payment.exists({ userId: user._id, status: "PENDING", m_payment_id: { $not: /^PO-TEST-/ } }).session(session);
  if (pending) return "A payment is still pending. Contact support before deleting your account.";
  const paidActive = new Date(user.paidUntil || 0) > new Date() || new Date(user.premiumExpiresAt || 0) > new Date();
  // Legacy paid accounts without a verified cancellation or known sandbox
  // payment may have billing arrangements outside the current integration.
  if (paidActive && !recurring && !(external && ["paid","cancelled"].includes(external.state))) {
    const testPayment = await Payment.exists({ userId: user._id, status: "COMPLETE", m_payment_id: user.lastPaymentId, $and: [{ m_payment_id: /^PO-TEST-/ }] }).session(session);
    if (!testPayment) return "Contact support to confirm that automatic billing is stopped before deleting your account.";
  }
  return null;
}
async function deliverDeletionNotices(NoticeModel = AccountDeletionNotice) {
  for (let i = 0; i < 20; i++) {
    const now = new Date();
    const notice = await NoticeModel.findOneAndUpdate({ nextAttemptAt: { $lte: now }, $or: [{ lockedUntil: null }, { lockedUntil: { $lte: now } }] },
      { $set: { lockedUntil: new Date(Date.now() + 10 * 60 * 1000) }, $inc: { attempts: 1 } }, { new: true });
    if (!notice) break;
    try {
      await sendEmail({ to: notice.recipient, subject: notice.subject, text: notice.body });
      await NoticeModel.deleteOne({ _id: notice._id, lockedUntil: notice.lockedUntil });
    } catch (error) {
      await NoticeModel.updateOne({ _id: notice._id, lockedUntil: notice.lockedUntil }, { $set: { lockedUntil: null, nextAttemptAt: new Date(Date.now() + Math.min(60, 2 ** Math.min(notice.attempts, 6)) * 60000) } });
      console.error("Queued email delivery failed", String(notice._id));
    }
  }
}
app.post("/api/profile/me/deletion-code", authRequired, deletionLimiter, async (req, res) => {
  try {
    const user = await User.findById(req.user.userId).select(deletionFields);
    if (!user || user.role !== "learner" || !user.emailVerified) return res.status(403).json({ message: "A verified learner account is required." });
    const review = await deletionNeedsReview(user);
    if (review) return res.status(409).json({ message: review });
    const now = new Date();
    const code = String(crypto.randomInt(100000, 1000000));
    const hash = deletionHash(user._id, user.email, code);
    const claimed = await User.updateOne({ _id: user._id, role: "learner", email: user.email, emailVerified: true, $or: [{ accountDeletionSentAt: null }, { accountDeletionSentAt: { $lte: new Date(Date.now() - 60000) } }] },
      { $set: { accountDeletionCodeHash: hash, accountDeletionExpiresAt: new Date(Date.now() + 600000), accountDeletionAttempts: 0, accountDeletionSentAt: now, accountDeletionEmail: user.email } });
    if (!claimed.modifiedCount) return res.status(429).json({ message: "Please wait one minute before requesting another code." });
    try {
      await sendEmail({ to: user.email, subject: "Practice Online account deletion verification", text: `Your account deletion code is ${code}. It expires in 10 minutes. Do not share it. If you did not request deletion, ignore this email and contact support.` });
    } catch (error) {
      await User.updateOne({ _id: user._id, accountDeletionCodeHash: hash }, { $set: { accountDeletionCodeHash: null, accountDeletionExpiresAt: null } });
      return res.status(503).json({ message: "Could not send your verification code. Please try again later." });
    }
    return res.json({ message: "Verification code sent to your registered email." });
  } catch (error) {
    console.error("Deletion code request failed", error.message);
    return res.status(500).json({ message: "Could not request verification code." });
  }
});
app.delete("/api/profile/me", authRequired, deletionLimiter, async (req, res) => {
  const code = req.body?.code;
  if (typeof code !== "string" || !/^\d{6}$/.test(code) || req.body?.confirm !== true) return res.status(400).json({ message: "Enter the six-digit code and confirm deletion." });
  let stage = "verify-account";
  let session;
  let photo = "";
  try {
    const user = await User.findById(req.user.userId).select(deletionFields);
    if (!user || user.role !== "learner" || !user.emailVerified) return res.status(403).json({ message: "A verified learner account is required." });
    const review = await deletionNeedsReview(user);
    if (review) return res.status(409).json({ message: review });
    const hash = deletionHash(user._id, user.email, code);
    const filter = { _id: user._id, role: "learner", email: user.email, emailVerified: true, accountDeletionEmail: user.email, accountDeletionExpiresAt: { $gt: new Date() }, accountDeletionAttempts: { $lt: 5 }, accountDeletionCodeHash: user.accountDeletionCodeHash };
    if (!user.accountDeletionCodeHash || user.accountDeletionCodeHash !== hash) {
      if (user.accountDeletionCodeHash) await User.updateOne(filter, { $inc: { accountDeletionAttempts: 1 } });
      return res.status(400).json({ message: "Invalid or expired code. Request a new code if needed." });
    }
    stage = "start-transaction";
    session = await mongoose.startSession();
    await session.withTransaction(async () => {
      stage = "verify-transaction";
      const current = await User.findOne({ ...filter, accountDeletionExpiresAt: { $gt: new Date() } }).session(session);
      if (!current) throw Object.assign(new Error("Verification expired or used."), { publicStatus: 400 });
      const review = await deletionNeedsReview(current, session);
      if (review) throw Object.assign(new Error(review), { publicStatus: 409 });
      stage = "delete-user";
      const removed = await User.deleteOne({ ...filter, accountDeletionExpiresAt: { $gt: new Date() } }, { session });
      if (removed.deletedCount !== 1) throw Object.assign(new Error("Verification expired or used."), { publicStatus: 400 });
      stage = "delete-results";
      await Result.deleteMany({ userId: current._id }, { session });
      stage = "delete-ratings";
      await QuizRating.deleteMany({ learnerId: current._id }, { session });
      stage = "remove-announcement-responses";
      await Announcement.updateMany({ "responses.student": current._id }, { $pull: { responses: { student: current._id } } }, { session });
      photo = current.profilePhoto || "";
      const name = current.firstName || "Learner";
      const reference = current.learnerNumber || current.studentNumber || String(current._id);
      const date = formatEmailDate(new Date());
      stage = "queue-confirmation-emails";
      await AccountDeletionNotice.insertMany([
        { recipient: current.email, subject: "Your Practice Online account has been deleted", body: `Hi ${name},\n\nYour Practice Online account has been successfully deleted. You no longer have access to your account or saved results. Thank you for being part of Practice Online. If you did not request this, contact ${SUPPORT_NOTIFICATION_EMAIL}.\n\nKind regards,\nPractice Online Team` },
        { recipient: SUPPORT_NOTIFICATION_EMAIL, subject: `Account deletion notification - ${reference}`, body: `An account has been deleted.\nName: ${current.fullName || name}\nEmail: ${current.email}\nUsername: ${current.username}\nLearner reference: ${reference}\nAccount type: ${current.accountType}\nGrade: ${current.grade || "Not applicable"}\nRegistered: ${formatEmailDate(current.createdAt)}\nDeleted: ${date} (South Africa)` }
      ], { session, ordered: true });
      stage = "commit-transaction";
    });
    if (photo.startsWith("/uploads/profile/")) {
      const filename = path.basename(photo);
      if (filename.startsWith(`user-${user._id}-`)) await fs.promises.unlink(path.join(profileUploadDir, filename)).catch(error => { if (error.code !== "ENOENT") console.error("Deleted account photo cleanup failed", error.code); });
    }
    // Notifications were committed atomically with deletion; the scheduler retries delivery.
    return res.json({ message: "Your account has been deleted. Confirmation emails have been queued.", deleted: true });
  } catch (error) {
    if (error.publicStatus) return res.status(error.publicStatus).json({ message: error.message });
    console.error("Account deletion failed", { stage, name: error.name, code: error.code, message: error.message });
    return res.status(500).json({ message: "Could not complete account deletion. Please contact support." });
  } finally { if (session) await session.endSession(); }
});

app.post(
  "/api/profile/me/photo",
  authRequired,
  uploadProfilePhoto.single("photo"),
  async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ message: "No image uploaded." });
      }

      const user = await User.findById(req.user.userId);
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }

      if (user.profilePhoto && user.profilePhoto.startsWith("/uploads/profile/")) {
        const oldPath = path.join(__dirname, user.profilePhoto.replace(/^\/+/, ""));
        if (fs.existsSync(oldPath)) {
          fs.unlinkSync(oldPath);
        }
      }

      user.profilePhoto = `/uploads/profile/${req.file.filename}`;
      await user.save();

      return res.json({
        message: "Profile photo uploaded successfully.",
        profilePhoto: user.profilePhoto,
      });
    } catch (error) {
      console.error("POST /api/profile/me/photo error:", error.message);
      return res.status(500).json({ message: "Failed to upload profile photo" });
    }
  }
);

app.delete("/api/profile/me/photo", authRequired, async (req, res) => {
  try {
    const user = await User.findById(req.user.userId);
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    if (user.profilePhoto && user.profilePhoto.startsWith("/uploads/profile/")) {
      const oldPath = path.join(__dirname, user.profilePhoto.replace(/^\/+/, ""));
      if (fs.existsSync(oldPath)) {
        fs.unlinkSync(oldPath);
      }
    }

    user.profilePhoto = "";
    await user.save();

    return res.json({ message: "Profile photo removed successfully." });
  } catch (error) {
    console.error("DELETE /api/profile/me/photo error:", error.message);
    return res.status(500).json({ message: "Failed to remove profile photo" });
  }
});

/* ------------------ ADMIN STATS ------------------ */
app.get("/api/admin/stats", authRequired, adminOnly, async (req, res) => {
  try {
    const [
      totalUsers,
      totalAssessments,
      quizzesByGradeRaw,
      learnersByGradeRaw,
      accountTypeByGradeRaw,
    ] = await Promise.all([
      User.countDocuments({}),
      Quiz.countDocuments({}),
      Quiz.aggregate([
        { $match: { grade: { $gte: 8, $lte: 12 } } },
        { $group: { _id: "$grade", count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
      User.aggregate([
        {
          $match: {
            accountType: "learner",
            grade: { $gte: 8, $lte: 12 },
          },
        },
        { $group: { _id: "$grade", count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
      User.aggregate([
        {
          $match: {
            grade: { $gte: 8, $lte: 12 },
            accountType: { $in: ["learner", "practice"] },
          },
        },
        {
          $group: {
            _id: { grade: "$grade", accountType: "$accountType" },
            count: { $sum: 1 },
          },
        },
      ]),
    ]);

    const quizzesByGrade = [];
    const learnersByGrade = [];
    const accountTypeByGrade = [];

    for (let g = 8; g <= 12; g++) {
      const quizRow = quizzesByGradeRaw.find((x) => Number(x._id) === g);
      const learnerRow = learnersByGradeRaw.find((x) => Number(x._id) === g);

const learnerRowType = accountTypeByGradeRaw.find(
  (x) => Number(x._id.grade) === g && x._id.accountType === "learner"
);

const practiceRowType = accountTypeByGradeRaw.find(
  (x) => Number(x._id.grade) === g && x._id.accountType === "practice"
);

const learnerCount = learnerRowType ? Number(learnerRowType.count) : 0;
const practiceCount = practiceRowType ? Number(practiceRowType.count) : 0;

      quizzesByGrade.push({
        grade: g,
        count: quizRow ? Number(quizRow.count) : 0,
      });

      learnersByGrade.push({
        grade: g,
        count: learnerRow ? Number(learnerRow.count) : 0,
      });

      accountTypeByGrade.push({
        grade: g,
        learner: learnerCount,
        practice: practiceCount,
        total: learnerCount + practiceCount,
      });
    }

    const totalLearners = learnersByGrade.reduce((sum, row) => sum + row.count, 0);

    return res.json({
      totalUsers,
      totalAssessments,
      totalQuizzes: totalAssessments,
      totalLearners,
      quizzesByGrade,
      learnersByGrade,
      accountTypeByGrade,
    });
  } catch (e) {
    console.error("GET /api/admin/stats error:", e.message);
    return res.status(500).json({ message: "Server error" });
  }
});

app.get("/api/admin/leaderboard/filters", authRequired, adminOnly, async (req, res) => {
  try {
    const [gradesRaw, provincesRaw, districtRows] = await Promise.all([
      User.distinct("grade", {
        role: "learner",
        accountType: "learner",
        grade: { $ne: null },
      }),
      User.distinct("province", {
        role: "learner",
        accountType: "learner",
        province: { $exists: true, $ne: "" },
      }),
      User.find(
        {
          role: "learner",
          accountType: "learner",
          district: { $exists: true, $ne: "" },
        },
        "district province"
      ).lean(),
    ]);

    const grades = gradesRaw
      .map((g) => Number(g))
      .filter((g) => Number.isInteger(g))
      .sort((a, b) => a - b);

    const provinces = provincesRaw
      .map((p) => cleanSpaces(p))
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b));

    const districts = districtRows
      .map((row) => ({
        name: cleanSpaces(row.district || ""),
        province: cleanSpaces(row.province || ""),
      }))
      .filter((row) => row.name)
      .sort((a, b) => {
        const p = a.province.localeCompare(b.province);
        if (p !== 0) return p;
        return a.name.localeCompare(b.name);
      });

    return res.json({
      grades,
      provinces,
      districts,
    });
  } catch (e) {
    console.error("GET /api/admin/leaderboard/filters error:", e.message);
    return res.status(500).json({ message: "Server error" });
  }
});

app.get("/api/admin/leaderboard", authRequired, adminOnly, async (req, res) => {
  try {
    const period = String(req.query.period || "monthly").toLowerCase().trim();
    const grade = safeTrim(req.query.grade);
    const province = cleanSpaces(req.query.province || "");
    const district = cleanSpaces(req.query.district || "");
    const limit = Math.min(Math.max(Number(req.query.limit) || 10, 1), 100);

    const startDate = getPeriodStart(period);

    const resultMatch = {};
    if (startDate) {
      resultMatch.createdAt = { $gte: startDate };
    }

    const userFieldMatch = {
      "user.role": "learner",
      "user.accountType": "learner",
    };

    if (grade) userFieldMatch["user.grade"] = Number(grade);
    if (province) userFieldMatch["user.province"] = province;
    if (district) userFieldMatch["user.district"] = district;

    const learnerRows = await Result.aggregate([
      { $match: resultMatch },
      {
        $lookup: {
          from: "users",
          localField: "userId",
          foreignField: "_id",
          as: "user",
        },
      },
      { $unwind: "$user" },
      { $match: userFieldMatch },
      {
        $group: {
          _id: "$user._id",
          fullName: { $first: "$user.fullName" },
          username: { $first: "$user.username" },
          province: { $first: "$user.province" },
          district: { $first: "$user.district" },
          grade: { $first: "$user.grade" },
          average: { $avg: "$percent" },
          best: { $max: "$percent" },
          quizzesCounted: { $sum: 1 },
        },
      },
      {
        $project: {
          _id: 0,
          userId: "$_id",
          fullName: { $ifNull: ["$fullName", ""] },
          username: { $ifNull: ["$username", ""] },
          province: { $ifNull: ["$province", ""] },
          district: { $ifNull: ["$district", ""] },
          grade: { $ifNull: ["$grade", null] },
          average: { $round: ["$average", 0] },
          best: { $round: ["$best", 0] },
          quizzesCounted: 1,
        },
      },
      { $sort: { average: -1, best: -1, quizzesCounted: -1, fullName: 1, username: 1 } },
    ]);

    const rows = learnerRows.slice(0, limit).map((row, index) => ({
      rank: index + 1,
      fullName: cleanSpaces(row.fullName || ""),
      username: cleanSpaces(row.username || ""),
      province: cleanSpaces(row.province || ""),
      district: cleanSpaces(row.district || ""),
      grade: row.grade ?? "",
      average: Number(row.average || 0),
      best: Number(row.best || 0),
      quizzesCounted: Number(row.quizzesCounted || 0),
    }));

    const learnersCounted = learnerRows.length;
    const topLearner = rows.length ? rows[0] : null;

    const provinceAgg = await Result.aggregate([
      { $match: resultMatch },
      {
        $lookup: {
          from: "users",
          localField: "userId",
          foreignField: "_id",
          as: "user",
        },
      },
      { $unwind: "$user" },
      {
        $match: {
          ...userFieldMatch,
          "user.province": { $exists: true, $ne: "" },
        },
      },
      {
        $group: {
          _id: "$user.province",
          average: { $avg: "$percent" },
        },
      },
      {
        $project: {
          _id: 0,
          name: "$_id",
          average: { $round: ["$average", 0] },
        },
      },
      { $sort: { average: -1, name: 1 } },
      { $limit: 1 },
    ]);

    const districtAgg = await Result.aggregate([
      { $match: resultMatch },
      {
        $lookup: {
          from: "users",
          localField: "userId",
          foreignField: "_id",
          as: "user",
        },
      },
      { $unwind: "$user" },
      {
        $match: {
          ...userFieldMatch,
          "user.district": { $exists: true, $ne: "" },
        },
      },
      {
        $group: {
          _id: "$user.district",
          average: { $avg: "$percent" },
        },
      },
      {
        $project: {
          _id: 0,
          name: "$_id",
          average: { $round: ["$average", 0] },
        },
      },
      { $sort: { average: -1, name: 1 } },
      { $limit: 1 },
    ]);

    return res.json({
      period,
      rows,
      topLearner: topLearner
        ? {
            fullName: topLearner.fullName || "",
            username: topLearner.username || "",
            province: topLearner.province || "",
            district: topLearner.district || "",
            grade: topLearner.grade ?? "",
            average: topLearner.average || 0,
            best: topLearner.best || 0,
            quizzesCounted: topLearner.quizzesCounted || 0,
          }
        : null,
      topProvince: provinceAgg[0] || null,
      topDistrict: districtAgg[0] || null,
      learnersCounted,
    });
  } catch (e) {
    console.error("GET /api/admin/leaderboard error:", e.message);
    return res.status(500).json({ message: "Server error" });
  }
});

/* ------------------ INTERNAL REVIEW ROUTES ------------------ */
/*
 * This must be registered before the existing GET /api/quizzes route.
 * The internal review router intercepts only requests that include
 * includeInternalReviews=true or includeRatings=true.
 */
app.use(
  createInternalReviewRoutes({
    authRequired,
    Quiz,
    User,
  })
);

/* ------------------ QUIZZES ------------------ */


function poRequiresPremium(quiz) {
  return String(quiz.accessLevel || "").toLowerCase() === "premium" || quiz.isPremium === true || quiz.requiresPayment === true || Number(quiz.accessFee) > 0 || readPracticeClassification(quiz).practiceCategory === "exam_style" || normalizeAssessmentContentType(quiz.contentType) !== "quiz";
}
function poHasPaidAccess(user) {
  return canManageQuizzes(user.role) || (user.subscriptionStatus === "active" && Date.parse(user.paidUntil) > Date.now()) || (user.premium === true && Date.parse(user.premiumExpiresAt) > Date.now());
}
const PO_ENTITLEMENT_FIELDS = " subscriptionStatus paidUntil premium premiumExpiresAt";

app.get("/api/quizzes", authRequired, async (req, res) => {
  try {
    const u = await User.findById(req.user.userId).select(
      "role grade accountType userCategory onboardingCompleted emailVerified" + PO_ENTITLEMENT_FIELDS
    );

    if (!u) {
      return res.status(401).json({
        message: "User not found"
      });
    }

    const wantsAll = String(req.query.all || "") === "1";
    let filter = {};

    if (isPrivilegedRole(u.role) && wantsAll) {
      filter = {};
    } else if (canManageQuizzes(u.role)) {
      if (req.query.onlyPublished === "1") {
        filter.isPublished = true;
      }
    } else {
      const learnerGrade = Number(u.grade);

      const browseGrades = canBrowseGrades(u);
      if (!browseGrades && (!Number.isInteger(learnerGrade) || learnerGrade < 8 || learnerGrade > 12)) {
        console.warn("GET /api/quizzes: learner has no valid grade", {
          userId: String(u._id),
          role: u.role,
          accountType: u.accountType,
          grade: u.grade,
        });

        return res.json([]);
      }

      const now = new Date();

      /*
       * Backward-compatible learner visibility:
       * - Match the learner's grade.
       * - Also allow weekly challenges and assessments marked for all learners.
       * - Explicit drafts (isPublished:false) remain hidden.
       * - Older assessments with no isPublished/publishAt fields remain visible.
       * - Respect scheduled and availability dates when those fields exist.
       */
      filter.$and = [
        browseGrades ? {grade: {$gte:8,$lte:12}, contentType: {$in:["quiz","Quiz","quizzes","Quizzes",null]}, isFrozen:{$ne:true}} : {
          $or: [
            { grade: learnerGrade },
            { isForAllLearners: true },
            {
              contentType: {
                $in: [
                  "weeklyChallenge",
                  "weeklychallenge",
                  "challengeOfTheWeek",
                  "challengeoftheweek"
                ]
              }
            }
          ]
        },
        {
          $or: [
            { isPublished: true },
            { isPublished: null },
            { isPublished: { $exists: false } }
          ]
        },
        {
          $or: [
            { publishAt: null },
            { publishAt: { $exists: false } },
            { publishAt: { $lte: now } }
          ]
        },
        {
          $or: [
            { availableFrom: null },
            { availableFrom: { $exists: false } },
            { availableFrom: { $lte: now } }
          ]
        },
        {
          $or: [
            { availableUntil: null },
            { availableUntil: { $exists: false } },
            { availableUntil: { $gte: now } }
          ]
        }
      ];
    }

    const quizzes = await Quiz.find(filter)
      .sort({ createdAt: -1 })
      .select(
        "assessmentCode grade subject curriculum language term chapter title topic subtopic version keywords contentType audience isForAllLearners accessLevel isPremium requiresPayment accessFee paper difficulty practiceCategory practiceLevel questions timeLimitMinutes instructions assessmentInstructions learningObjectives isFrozen availableFrom availableUntil marksReleaseAt createdAt updatedAt frozenAt isPublished publishedAt publishAt sendPublishEmail"
      )
      .lean();

    console.log("GET /api/quizzes result", {
      userId: String(u._id),
      role: u.role,
      accountType: u.accountType,
      grade: u.grade,
      count: quizzes.length,
    });

    return res.json(quizzes.map(quiz => {
      const data = quizWithPracticeClassification(quiz);
      if (canManageQuizzes(u.role)) return data;
      const locked = poRequiresPremium(quiz) && !poHasPaidAccess(u);
      if (!locked) return { ...data, locked: false };
      const questionCount = (quiz.questions || []).filter(q => String(q.type || "mcq").toLowerCase() !== "note").length;
      const { questions, instructions, assessmentInstructions, learningObjectives, ...metadata } = data;
      return { ...metadata, questionCount, locked: true };
    }));
  } catch (e) {
    console.error("GET /api/quizzes error:", e.message);

    return res.status(500).json({
      message: "Server error"
    });
  }
});

/* ------------------ QUIZ PDF DOWNLOADS ------------------ */
registerQuizDownloads(app, { authRequired, Quiz, User, rateLimit });

app.get("/api/quizzes/:id", authRequired, async (req, res) => {
  try {
    const quiz = await Quiz.findById(req.params.id);
    if (!quiz) return res.status(404).json({ message: "Not found" });

    const u = await User.findById(req.user.userId).select("role grade accountType userCategory onboardingCompleted emailVerified" + PO_ENTITLEMENT_FIELDS);
    if (!u) return res.status(401).json({ message: "User not found" });

    if (canManageQuizzes(u.role) || isPrivilegedRole(u.role)) {
      return res.json(quizWithPracticeClassification(quiz));
    }

    if (poRequiresPremium(quiz) && !poHasPaidAccess(u)) {
      return res.status(403).json({ message: "Upgrade to Premium to access this assessment." });
    }
    const normalizedContentType = normalizeAssessmentContentType(quiz.contentType);
    const availableToAllLearners =
      quiz.isForAllLearners === true ||
      String(quiz.audience || "").toLowerCase() === "all" ||
      normalizedContentType === "weeklyChallenge";

    if (!(canBrowseGrades(u) && normalizedContentType === "quiz" && Number(quiz.grade)>=8 && Number(quiz.grade)<=12 && !quiz.isFrozen) && !availableToAllLearners && Number(quiz.grade) !== Number(u.grade)) {
      return res.status(403).json({ message: "Not allowed" });
    }

    const now = new Date();

    // Only an explicit false value is treated as a draft.
    // Missing legacy publishing fields remain learner-visible.
    if (quiz.isPublished === false) {
      return res.status(403).json({
        message: "This assessment is not yet published."
      });
    }

    if (quiz.publishAt && new Date(quiz.publishAt) > now) {
      return res.status(403).json({
        message: "This assessment is not yet published."
      });
    }

    if (quiz.availableFrom && new Date(quiz.availableFrom) > now) {
      return res.status(403).json({
        message: "This assessment is not available yet."
      });
    }

    if (quiz.availableUntil && new Date(quiz.availableUntil) < now) {
      return res.status(403).json({
        message: "This assessment is no longer available."
      });
    }

    return res.json(quizWithPracticeClassification(quiz));
  } catch {
    return res.status(500).json({ message: "Server error" });
  }
});

app.post("/api/quizzes", authRequired, quizManagerOnly, async (req, res) => {
  try {
    const {
      grade,
      subject,
      curriculum,
      language,
      term,
      chapter,
      title,
      topic,
      subtopic,
      version,
      keywords,
      contentType,
      audience,
      isForAllLearners,
      accessLevel,
      accessFee,
      paper,
      timeLimitMinutes,
      instructions,
      assessmentInstructions,
      learningObjectives,
      questions,
      difficulty,
      publishNow,
      publishAt,
      availableFrom,
      availableUntil,
      marksReleaseAt,
      sendPublishEmail,
    } = req.body;

    const finalContentType = normalizeAssessmentContentType(contentType);

    if (!title || !topic || !Array.isArray(questions) || questions.length === 0) {
      return res.status(400).json({
        message: "Topic, title, and questions are required.",
      });
    }

    const finalSubject = normalizeQuizSubject(subject);
    if (!finalSubject) {
      return res.status(400).json({
        message: "Subject is required and must be Mathematics or Physics.",
      });
    }

    let g = null;
    if (finalContentType !== "weeklyChallenge") {
      g = Number(grade);
      if (!Number.isInteger(g) || g < 8 || g > 12) {
        return res.status(400).json({
          message: "Grade must be between 8 and 12.",
        });
      }
    }

    const parsedTerm = Number(term ?? 1);
    if (!Number.isInteger(parsedTerm) || parsedTerm < 1 || parsedTerm > 4) {
      return res.status(400).json({ message: "Term must be between 1 and 4." });
    }

    const parsedChapter = Number(chapter ?? 1);
    if (!Number.isInteger(parsedChapter) || parsedChapter < 1) {
      return res.status(400).json({ message: "Chapter must be 1 or more." });
    }

    const normalizedQuestions = [];
    try {
      for (const question of questions) {
        normalizedQuestions.push(normalizeQuestionForSave({ ...question }));
      }
    } catch (error) {
      return res.status(400).json({ message: error.message });
    }

    const publishAtRaw = validDateOrNull(publishAt);
    const availableFromRaw = validDateOrNull(availableFrom);
    const availableUntilRaw = validDateOrNull(availableUntil);
    const marksReleaseAtRaw = validDateOrNull(marksReleaseAt);

    if (publishAtRaw === "INVALID") {
      return res.status(400).json({ message: "Invalid publish date/time." });
    }
    if (availableFromRaw === "INVALID") {
      return res.status(400).json({ message: "Invalid Available From date/time." });
    }
    if (availableUntilRaw === "INVALID") {
      return res.status(400).json({ message: "Invalid Available Until date/time." });
    }
    if (marksReleaseAtRaw === "INVALID") {
      return res.status(400).json({ message: "Invalid marks release date/time." });
    }
    if (
      availableFromRaw &&
      availableUntilRaw &&
      availableUntilRaw <= availableFromRaw
    ) {
      return res.status(400).json({
        message: "Available Until must be after Available From.",
      });
    }

    let isPublished = false;
    let publishedAt = null;
    let finalPublishAt = null;

    if (Boolean(publishNow)) {
      isPublished = true;
      publishedAt = new Date();
    } else if (publishAtRaw) {
      isPublished = true;
      finalPublishAt = publishAtRaw;
    }

    const finalAccessLevel = normalizeQuizAccessLevel(accessLevel);
    const finalAssessmentInstructions = String(
      assessmentInstructions || instructions || ""
    ).trim();

    let classification;
    try {
      classification = resolvePracticeClassification(req.body, { difficulty: normalizeDifficulty(difficulty) });
    } catch (error) {
      return res.status(400).json({ message: error.message });
    }

    const quizPayload = {
      grade: g,
      subject: finalSubject,
      curriculum: cleanSpaces(curriculum || "CAPS") || "CAPS",
      language: cleanSpaces(language || "English") || "English",
      term: parsedTerm,
      chapter: parsedChapter,
      title: cleanSpaces(title),
      topic: cleanSpaces(topic),
      subtopic: cleanSpaces(subtopic || ""),
      version: cleanSpaces(version || "1.0") || "1.0",
      keywords: normalizeKeywords(keywords),
      paper: normalizePaper(paper),
      contentType: finalContentType,
      audience: audience || "grade",
      isForAllLearners: !!isForAllLearners,
      accessLevel: finalAccessLevel,
      isPremium: finalAccessLevel === "premium",
      requiresPayment: finalAccessLevel === "premium",
      accessFee:
        finalAccessLevel === "premium"
          ? Math.max(0, Number(accessFee) || 0)
          : 0,
      difficulty: normalizeDifficulty(difficulty),
      ...classification,
      timeLimitMinutes: Number(timeLimitMinutes) || 10,
      questions: normalizedQuestions,
      instructions: finalAssessmentInstructions,
      assessmentInstructions: finalAssessmentInstructions,
      learningObjectives: normalizeLearningObjectives(learningObjectives),
      isFrozen: false,
      frozenAt: null,
      availableFrom: availableFromRaw || null,
      availableUntil: availableUntilRaw || null,
      marksReleaseAt: marksReleaseAtRaw || null,
      isPublished,
      publishedAt,
      publishAt: finalPublishAt,
      publishedBy: isPublished ? req.user.userId : null,
      sendPublishEmail: !!sendPublishEmail,
    };

    let generatedCode = null;
    let quiz = null;
    const maximumCodeAttempts = 8;

    for (let attempt = 1; attempt <= maximumCodeAttempts; attempt += 1) {
      generatedCode = await generateAssessmentCode(g, finalContentType);

      try {
        quiz = await Quiz.create({
          ...quizPayload,
          assessmentCode: generatedCode.assessmentCode,
        });
        break;
      } catch (error) {
        if (
          !isAssessmentCodeDuplicateError(error) ||
          attempt === maximumCodeAttempts
        ) {
          throw error;
        }
      }
    }

    if (!quiz || !generatedCode) {
      throw new Error("Could not allocate a unique assessment code.");
    }

    res.status(201).json({
      message: Boolean(publishNow)
        ? "Assessment published."
        : finalPublishAt
        ? "Assessment scheduled for publishing."
        : "Assessment saved as draft.",
      quizId: quiz._id,
      assessmentCode: quiz.assessmentCode,
      assessmentSequence: generatedCode.assessmentSequence,
      assessmentCounterKey: generatedCode.assessmentCounterKey,
      subject: quiz.subject,
      ...readPracticeClassification(quiz),
      marksReleaseAt: quiz.marksReleaseAt,
      accessLevel: quiz.accessLevel,
      isPublished: quiz.isPublished,
      publishAt: quiz.publishAt,
    });

    if (Boolean(publishNow) && !!sendPublishEmail) {
      setImmediate(async () => {
        await sendPublishedQuizEmails(quiz);
      });
    }

    return;
  } catch (e) {
    console.error("POST /api/quizzes error:", e.message);
    return res.status(500).json({ message: "Could not save assessment" });
  }
});

/* ------------------ FINAL FIXED PUT ROUTE ------------------ */
app.put("/api/quizzes/:id", authRequired, quizManagerOnly, async (req, res) => {
  try {
    const quiz = await Quiz.findById(req.params.id);
    if (!quiz) {
      return res.status(404).json({ message: "Assessment not found." });
    }

    // Classification-only edit: do not rewrite or validate unrelated legacy questions.
    if (hasPracticeClassification(req.body) && Object.keys(req.body).every(key => practiceClassificationKeys.includes(key))) {
      let classification;
      try {
        classification = resolvePracticeClassification(req.body, quiz);
      } catch (error) {
        return res.status(400).json({ message: error.message });
      }
      const updated = await Quiz.findByIdAndUpdate(quiz._id, { $set: classification }, { new: true, runValidators: true });
      if (!updated) return res.status(404).json({ message: "Assessment not found." });
      return res.json(quizWithPracticeClassification(updated));
    }

    const originalGrade = quiz.grade;
    const originalContentType = normalizeAssessmentContentType(quiz.contentType);

    const allowed = [
      "grade",
      "subject",
      "curriculum",
      "language",
      "term",
      "chapter",
      "title",
      "topic",
      "subtopic",
      "version",
      "keywords",
      "contentType",
      "paper",
      "difficulty",
      "instructions",
      "assessmentInstructions",
      "learningObjectives",
      "timeLimitMinutes",
      "availableFrom",
      "availableUntil",
      "marksReleaseAt",
      "questions",
      "isFrozen",
      "frozenAt",
      "isPublished",
      "publishedAt",
      "publishAt",
      "sendPublishEmail",
      "accessLevel",
      "accessFee",
    ];

    for (const key of allowed) {
      if (!(key in req.body)) continue;

      if (key === "grade") {
        if (quiz.contentType === "weeklyChallenge") continue;
        const grade = Number(req.body.grade);
        if (!Number.isInteger(grade) || grade < 8 || grade > 12) {
          return res.status(400).json({
            message: "Grade must be between 8 and 12.",
          });
        }
        quiz.grade = grade;
        continue;
      }

      if (key === "contentType") {
        quiz.contentType = normalizeAssessmentContentType(req.body.contentType);
        if (quiz.contentType === "weeklyChallenge") {
          quiz.grade = null;
          quiz.audience = "all";
          quiz.isForAllLearners = true;
        } else {
          quiz.audience = "grade";
          quiz.isForAllLearners = false;
        }
        continue;
      }

      if (key === "subject") {
        const normalizedSubject = normalizeQuizSubject(req.body.subject);
        if (!normalizedSubject) {
          return res.status(400).json({
            message: "Subject is required and must be Mathematics or Physics.",
          });
        }
        quiz.subject = normalizedSubject;
        continue;
      }

      if (["curriculum", "language", "title", "topic", "subtopic", "version"].includes(key)) {
        quiz[key] = cleanSpaces(req.body[key] || "");
        continue;
      }

      if (key === "keywords") {
        quiz.keywords = normalizeKeywords(req.body.keywords);
        continue;
      }

      if (key === "term") {
        const term = Number(req.body.term);
        if (!Number.isInteger(term) || term < 1 || term > 4) {
          return res.status(400).json({ message: "Term must be between 1 and 4." });
        }
        quiz.term = term;
        continue;
      }

      if (key === "chapter") {
        const chapter = Number(req.body.chapter);
        if (!Number.isInteger(chapter) || chapter < 1) {
          return res.status(400).json({ message: "Chapter must be 1 or more." });
        }
        quiz.chapter = chapter;
        continue;
      }

      if (key === "paper") {
        quiz.paper = normalizePaper(req.body.paper);
        continue;
      }

      if (key === "difficulty") {
        quiz.difficulty = normalizeDifficulty(req.body.difficulty);
        continue;
      }

      if (key === "instructions" || key === "assessmentInstructions") {
        const value = String(req.body[key] || "").trim();
        quiz.instructions = value;
        quiz.assessmentInstructions = value;
        continue;
      }

      if (key === "learningObjectives") {
        quiz.learningObjectives = normalizeLearningObjectives(
          req.body.learningObjectives
        );
        continue;
      }

      if (key === "timeLimitMinutes") {
        const timeLimit = Number(req.body.timeLimitMinutes);
        if (!Number.isFinite(timeLimit) || timeLimit < 1 || timeLimit > 180) {
          return res.status(400).json({
            message: "Time limit must be 1–180 minutes.",
          });
        }
        quiz.timeLimitMinutes = timeLimit;
        continue;
      }

      if (["availableFrom", "availableUntil", "marksReleaseAt"].includes(key)) {
        if (!req.body[key]) {
          quiz[key] = null;
        } else {
          const date = new Date(req.body[key]);
          if (isNaN(date.getTime())) {
            const messages = {
              availableFrom: "Invalid Available From date/time.",
              availableUntil: "Invalid Available Until date/time.",
              marksReleaseAt: "Invalid marks release date/time.",
            };
            return res.status(400).json({ message: messages[key] });
          }
          quiz[key] = date;
        }
        continue;
      }

      if (["isFrozen", "isPublished", "sendPublishEmail"].includes(key)) {
        quiz[key] = !!req.body[key];
        continue;
      }

      if (["frozenAt", "publishedAt", "publishAt"].includes(key)) {
        quiz[key] = req.body[key] ? new Date(req.body[key]) : null;
        continue;
      }

      if (key === "accessLevel") {
        quiz.accessLevel = normalizeQuizAccessLevel(req.body.accessLevel);
        quiz.isPremium = quiz.accessLevel === "premium";
        quiz.requiresPayment = quiz.accessLevel === "premium";
        if (quiz.accessLevel === "standard") quiz.accessFee = 0;
        continue;
      }

      if (key === "accessFee") {
        const fee = Number(req.body.accessFee);
        if (!Number.isFinite(fee) || fee < 0) {
          return res.status(400).json({
            message: "Access fee must be 0 or more.",
          });
        }
        quiz.accessFee = quiz.accessLevel === "premium" ? fee : 0;
        continue;
      }

      if (key === "questions") {
        if (!Array.isArray(req.body.questions) || req.body.questions.length === 0) {
          return res.status(400).json({ message: "Questions are required." });
        }

        try {
          quiz.questions = req.body.questions.map((question) =>
            normalizeQuestionForSave({ ...question })
          );
        } catch (error) {
          return res.status(400).json({ message: error.message });
        }
      }
    }

    if (hasPracticeClassification(req.body)) {
      try {
        const classification = resolvePracticeClassification(req.body, quiz);
        quiz.practiceCategory = classification.practiceCategory;
        quiz.practiceLevel = classification.practiceLevel;
      } catch (error) {
        return res.status(400).json({ message: error.message });
      }
    }

    if (
      quiz.availableFrom &&
      quiz.availableUntil &&
      new Date(quiz.availableUntil).getTime() <=
        new Date(quiz.availableFrom).getTime()
    ) {
      return res.status(400).json({
        message: "Available Until must be after Available From.",
      });
    }

    for (const field of ["publishAt", "publishedAt", "frozenAt", "marksReleaseAt"]) {
      if (quiz[field] && isNaN(new Date(quiz[field]).getTime())) {
        return res.status(400).json({ message: `Invalid ${field} date/time.` });
      }
    }

    const finalContentType = normalizeAssessmentContentType(quiz.contentType);
    const gradeOrTypeChanged =
      Number(originalGrade) !== Number(quiz.grade) ||
      originalContentType !== finalContentType;

    if (gradeOrTypeChanged) {
      const maximumCodeAttempts = 8;
      let saved = false;

      for (let attempt = 1; attempt <= maximumCodeAttempts; attempt += 1) {
        const regeneratedCode = await generateAssessmentCode(
          quiz.grade,
          finalContentType,
          quiz._id
        );

        quiz.assessmentCode = regeneratedCode.assessmentCode;

        try {
          await quiz.save();
          saved = true;
          break;
        } catch (error) {
          if (
            !isAssessmentCodeDuplicateError(error) ||
            attempt === maximumCodeAttempts
          ) {
            throw error;
          }
        }
      }

      if (!saved) {
        throw new Error("Could not allocate a unique assessment code.");
      }
    } else {
      await quiz.save();
    }
    return res.json(quizWithPracticeClassification(quiz));
  } catch (e) {
    console.error("PUT /api/quizzes/:id error:", e.message);
    return res.status(500).json({ message: "Server error" });
  }
});

/* ------------------ BULK PRACTICE CLASSIFICATION ------------------ */
// Only explicitly selected IDs are updated. No question arrays are loaded or saved.
app.patch("/api/quizzes/bulk-classification", authRequired, quizManagerOnly, async (req, res) => {
  try {
    const input = req.body || {};
    if (!Array.isArray(input.ids) || input.ids.length === 0 || input.ids.length > 1000 ||
        input.ids.some(id => typeof id !== "string" || !/^[a-f0-9]{24}$/i.test(id))) {
      return res.status(400).json({ message: "Provide 1–1000 valid assessment IDs." });
    }
    if (!hasPracticeClassification(input) || Object.keys(input).some(key => key !== "ids" && !practiceClassificationKeys.includes(key))) {
      return res.status(400).json({ message: "Provide only ids, practiceCategory and/or practiceLevel." });
    }
    const ids = [...new Set(input.ids.map(id => id.toLowerCase()))];
    const quizzes = await Quiz.find({ _id: { $in: ids } })
      .select("_id difficulty practiceCategory practiceLevel").lean();
    if (quizzes.length !== ids.length) {
      return res.status(404).json({ message: "One or more selected assessments no longer exist. No updates were made." });
    }
    let updates;
    try {
      updates = quizzes.map(quiz => ({ _id: quiz._id, ...resolvePracticeClassification(input, quiz) }));
    } catch (error) {
      return res.status(400).json({ message: error.message });
    }
    const result = await Quiz.bulkWrite(updates.map(({ _id, ...classification }) => ({
      updateOne: { filter: { _id }, update: { $set: classification }, upsert: false }
    })), { ordered: true });
    return res.json({
      message: `Classification updated for ${result.matchedCount} of ${ids.length} selected assessments.`,
      requestedCount: ids.length,
      matchedCount: result.matchedCount,
      modifiedCount: result.modifiedCount,
      assessments: updates,
    });
  } catch (error) {
    console.error("PATCH /api/quizzes/bulk-classification error:", error.message);
    return res.status(500).json({ message: "Bulk classification update failed. Refresh the assessments to verify which changes were saved before retrying." });
  }
});

app.patch("/api/quizzes/:id/publish", authRequired, quizManagerOnly, async (req, res) => {
  try {
    const { publishNow, publishAt, sendPublishEmail } = req.body;

    const quiz = await Quiz.findById(req.params.id);
    if (!quiz) return res.status(404).json({ message: "Assessment not found." });

    const publishAtDate = validDateOrNull(publishAt);
    if (publishAtDate === "INVALID") {
      return res.status(400).json({ message: "Invalid publish date/time." });
    }

    quiz.sendPublishEmail =
      sendPublishEmail === undefined ? quiz.sendPublishEmail : !!sendPublishEmail;
    quiz.isPublished = true;
    quiz.publishedBy = req.user.userId;

    if (publishNow) {
      quiz.publishedAt = new Date();
      quiz.publishAt = null;
    } else {
      if (!publishAtDate) {
        return res.status(400).json({ message: "Publish date/time is required." });
      }
      quiz.publishAt = publishAtDate;
      quiz.publishedAt = null;
    }

    await quiz.save();

    if (publishNow && quiz.sendPublishEmail) {
      setImmediate(async () => {
        await sendPublishedQuizEmails(quiz);
      });
    }

    return res.json({
      message: publishNow
        ? "Assessment published successfully."
        : "Assessment scheduled for publishing.",
      quiz: quizWithPracticeClassification(quiz),
    });
  } catch (e) {
    console.error("PATCH /api/quizzes/:id/publish error:", e.message);
    return res.status(500).json({ message: "Server error" });
  }
});

app.delete("/api/quizzes/:id", authRequired, adminOnly, async (req, res) => {
  try {
    const quiz = await Quiz.findByIdAndDelete(req.params.id);
    if (!quiz) return res.status(404).json({ message: "Not found" });
    return res.json({ message: "Deleted" });
  } catch (e) {
    console.error("DELETE /api/quizzes/:id error:", e.message);
    return res.status(500).json({ message: "Server error" });
  }
});

/* ------------------ RESULTS ------------------ */

function isUnavailableBySchedule(quiz) {
  const now = new Date();

  if (quiz?.isFrozen) return true;

  if (quiz?.isPublished !== true) return true;
  if (quiz?.publishAt) {
    const p = new Date(quiz.publishAt);
    if (!isNaN(p.getTime()) && now < p) return true;
  }

  if (quiz?.availableFrom) {
    const from = new Date(quiz.availableFrom);
    if (!isNaN(from.getTime()) && now < from) return true;
  }
  if (quiz?.availableUntil) {
    const until = new Date(quiz.availableUntil);
    if (!isNaN(until.getTime()) && now > until) return true;
  }
  return false;
}

function normalizeAnswer(ans) {
  return String(ans || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/,/g, ".")
    .replace(/−/g, "-")
    .replace(/^[a-z][a-z0-9_]*\s*=\s*/, "");
}

function parseNumberOrFraction(input) {
  /*
   * Decimal comma and decimal point are equivalent throughout marking.
   * normalizeAnswer() converts decimal commas to decimal points, so:
   *   0,34 === 0.34
   *   11,66 === 11.66
   *   0,475 === 0.475
   */
  const s = normalizeAnswer(input);
  if (!s) return null;

  const numericPart = String.raw`[+-]?(?:\d+(?:\.\d+)?|\.\d+)`;

  const latexFraction = s.match(
    new RegExp(
      String.raw`^\\(?:dfrac|tfrac|frac)\{(${numericPart})\}\{(${numericPart})\}$`
    )
  );

  if (latexFraction) {
    const numerator = Number(latexFraction[1]);
    const denominator = Number(latexFraction[2]);

    if (
      !Number.isFinite(numerator) ||
      !Number.isFinite(denominator) ||
      denominator === 0
    ) {
      return null;
    }

    return numerator / denominator;
  }

  const m = s.match(
    new RegExp(String.raw`^(${numericPart})\/(${numericPart})$`)
  );
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (!Number.isFinite(a) || !Number.isFinite(b) || b === 0) return null;
    return a / b;
  }

  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function getNumericAcceptableRange(
  correctAnswer,
  configuredTolerance = 0
) {
  const normalized = normalizeAnswer(correctAnswer);
  const decimalMatch = normalized.match(
    /^[+-]?(?:\d+\.([0-9]+)|\.([0-9]+))$/
  );

  const decimalPart = decimalMatch
    ? String(decimalMatch[1] || decimalMatch[2] || "")
    : "";

  const configured = Number.isFinite(Number(configuredTolerance))
    ? Math.max(0, Number(configuredTolerance))
    : 0;

  /* For 9.16, accept the agreed inclusive range from 9.13 to 9.20. */
  if (decimalPart.length === 2) {
    return {
      lower: Math.max(configured, 0.03),
      upper: Math.max(configured, 0.04),
    };
  }

  const roundingTolerance = decimalPart
    ? (0.5 * (10 ** -decimalPart.length)) + 1e-12
    : 1e-12;

  return {
    lower: Math.max(configured, roundingTolerance),
    upper: Math.max(configured, roundingTolerance),
  };
}

function numericValuesAreInAcceptableRange(
  learnerValue,
  correctValue,
  correctAnswer,
  configuredTolerance = 0
) {
  /* Compare the mathematical values after rounding to two decimal places. */
  const roundForMarking = (value) => {
    const numericValue = Number(value);
    const direction = numericValue < 0 ? -1 : 1;
    const adjustment =
      direction * Number.EPSILON *
      Math.max(1, Math.abs(numericValue)) * 10;

    return Math.round((numericValue + adjustment) * 100) / 100;
  };

  if (
    Math.abs(
      roundForMarking(learnerValue) -
      roundForMarking(correctValue)
    ) <= 1e-12
  ) {
    return true;
  }

  const range = getNumericAcceptableRange(
    correctAnswer,
    configuredTolerance
  );

  const difference = learnerValue - correctValue;

  return (
    difference >= (-range.lower - 1e-12) &&
    difference <= (range.upper + 1e-12)
  );
}

function normalizeTextAnswer(s) {
  return normalizeAnswer(s);
}

/*
 * Flexible wording marker for written reasons / geometry statements.
 * Learners do not need to reproduce the memorandum sentence exactly.
 */
function normalizeConceptText(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/\u2212/g, "-")
    .replace(/[–—]/g, "-")
    .replace(/\\perp|⊥/g, " perpendicular ")
    .replace(/90\s*(?:°|degrees?|deg)\b/g, " perpendicular ")
    .replace(/\bright\s*angles?\b/g, " perpendicular ")
    .replace(/\bcentre\b/g, "center")
    .replace(/\bmid[-\s]?point\b/g, "midpoint")
    .replace(/\bbisected?\b|\bbisects?\b|\bbisecting\b/g, "midpoint")
    .replace(/\bmiddle\b/g, "midpoint")
    .replace(/\bparallel\s+to\b/g, "parallel")
    .replace(/\bperpendicular\s+to\b/g, "perpendicular")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function conceptTokens(value) {
  const stopWords = new Set([
    "a","an","the","of","to","is","are","was","were","be","being",
    "from","at","in","on","and","or","because","therefore","hence",
    "it","this","that","which","why"
  ]);

  return normalizeConceptText(value)
    .split(" ")
    .map(token => token.trim())
    .filter(token => token && !stopWords.has(token));
}

function flexibleConceptTextEquivalent(userAnswer, correctAnswer) {
  const user = normalizeConceptText(userAnswer);
  const correct = normalizeConceptText(correctAnswer);

  if (!user || !correct) return false;
  if (user === correct) return true;

  const userTokens = [...new Set(conceptTokens(user))];
  const correctTokens = [...new Set(conceptTokens(correct))];

  if (!userTokens.length || !correctTokens.length) return false;

  const userSet = new Set(userTokens);
  const correctSet = new Set(correctTokens);

  const relationshipTokens = [
    "perpendicular",
    "parallel",
    "equal",
    "midpoint",
    "tangent",
    "chord",
    "diameter",
    "radius",
    "center"
  ];

  const requiredRelationships = relationshipTokens.filter(token =>
    correctSet.has(token)
  );

  const relationshipSatisfied = requiredRelationships.every(token =>
    userSet.has(token)
  );

  const matchedCount = correctTokens.filter(token =>
    userSet.has(token)
  ).length;

  const coverage = matchedCount / correctTokens.length;

  if (correctTokens.length <= 4) {
    return relationshipSatisfied && coverage >= 0.75;
  }

  return relationshipSatisfied && coverage >= 0.60;
}


function splitPossibleAnswers(value) {
  return String(value || "")
    .split("|")
    .map(v => String(v || "").trim())
    .filter(Boolean);
}

/*
 * Accepted-alternative storage
 * ----------------------------
 * Some TXT assessments store several correct forms for ONE typed field as:
 *
 *   answer_1=1/2|answer_2=0.5|answer_3=0,5
 *
 * These are alternatives (OR), not three answers that the learner must
 * provide simultaneously.
 */
function extractKeyedAcceptedAlternatives(value) {
  const parts = String(value || "")
    .split("|")
    .map(part => String(part || "").trim())
    .filter(Boolean);

  if (parts.length < 2) return [];

  const alternatives = [];

  for (const part of parts) {
    const match = part.match(
      /^answer_\d+\s*=\s*(.+)$/i
    );

    if (!match) return [];

    const answerValue = String(match[1] || "").trim();
    if (!answerValue) return [];

    alternatives.push(answerValue);
  }

  return alternatives;
}

function splitLearnerAnswers(value) {
  return String(value || "")
    .trim()
    .split(/\s*(?:or|and|;|\|)\s*/i)
    .map(v => String(v || "").trim())
    .filter(Boolean);
}


/*
 * Coordinate values may use either decimal comma or decimal point.
 * Examples: (0,34;0) and (0.34;0) are mathematically identical.
 */
function parseFlexibleCoordinateAnswer(value) {
  let raw = String(value ?? "").trim();
  if (!raw) return null;

  raw = raw
    .replace(/\u2212/g, "-")
    .replace(/[–—]/g, "-")
    .replace(/\\left|\\right/g, "")
    .replace(/\\,/g, "")
    .trim();

  raw = raw.replace(
    /^\s*[A-Za-z][A-Za-z0-9_]*\s*(?=[(\[\{]|[-+0-9.])/,
    ""
  ).trim();

  raw = raw
    .replace(/^[\s(\[\{]+/, "")
    .replace(/[\s)\]\}]+$/, "")
    .trim();

  let separator = null;

  if (raw.includes(";")) {
    separator = ";";
  } else if (raw.includes(":")) {
    separator = ":";
  } else {
    const commaCount = (raw.match(/,/g) || []).length;
    if (commaCount === 1) separator = ",";
  }

  if (!separator) return null;

  const parts = raw
    .split(separator)
    .map(part => part.trim())
    .filter(Boolean);

  if (parts.length !== 2) return null;

  const x = parseNumberOrFraction(parts[0]);
  const y = parseNumberOrFraction(parts[1]);

  if (x === null || y === null) return null;

  return { x, y };
}

function parseFlexibleCoordinateCollection(value) {
  let raw = String(value ?? "").trim();
  if (!raw) return null;

  raw = raw
    .replace(/\u2212/g, "-")
    .replace(/[–—]/g, "-")
    .replace(/\\left|\\right/g, "")
    .replace(/\\,/g, "")
    .replace(/\\&/g, "&")
    .trim();

  const points = [];

  const bracketPattern =
    /(?:[A-Za-z][A-Za-z0-9_]*\s*)?[\(\[\{]\s*([^()\[\]{}]+?)\s*[\)\]\}]/g;

  let match;

  while ((match = bracketPattern.exec(raw)) !== null) {
    const point = parseFlexibleCoordinateAnswer(match[1]);
    if (point) points.push(point);
  }

  return points.length >= 2 ? points : null;
}

function flexibleCoordinateCollectionsEquivalent(left, right) {
  const learnerPoints = parseFlexibleCoordinateCollection(left);
  const correctPoints = parseFlexibleCoordinateCollection(right);

  if (!learnerPoints || !correctPoints) return false;
  if (learnerPoints.length !== correctPoints.length) return false;

  const used = new Set();

  for (const learnerPoint of learnerPoints) {
    let matchedIndex = -1;

    for (let index = 0; index < correctPoints.length; index += 1) {
      if (used.has(index)) continue;

      const correctPoint = correctPoints[index];

      const xMatches = numericValuesAreInAcceptableRange(
        learnerPoint.x,
        correctPoint.x,
        String(correctPoint.x)
      );

      const yMatches = numericValuesAreInAcceptableRange(
        learnerPoint.y,
        correctPoint.y,
        String(correctPoint.y)
      );

      if (xMatches && yMatches) {
        matchedIndex = index;
        break;
      }
    }

    if (matchedIndex < 0) return false;
    used.add(matchedIndex);
  }

  return true;
}

function compareTextAnswer(userAns, correctAns, mode, tolerance) {
  const uaRaw = String(userAns || "").trim();
  const caRaw = String(correctAns || "").trim();
  if (!caRaw) return false;

  /*
   * Multi-point coordinate answers must be checked BEFORE generic learner
   * answer splitting because semicolons are valid coordinate separators.
   * Point order and A/B labels do not affect correctness.
   */
  if (flexibleCoordinateCollectionsEquivalent(uaRaw, caRaw)) {
    return true;
  }

  if (
    String(mode || "exact").toLowerCase() !== "number_tolerance" &&
    flexibleConceptTextEquivalent(uaRaw, caRaw)
  ) {
    return true;
  }

  const keyedAlternatives =
    extractKeyedAcceptedAlternatives(caRaw);

  if (keyedAlternatives.length > 0) {
    /*
     * If the stored keyed values are coordinate points, they represent one
     * complete answer. Compare them as an unordered point collection first.
     */
    const combinedCoordinateAnswer = keyedAlternatives.join(", ");

    if (
      flexibleCoordinateCollectionsEquivalent(
        uaRaw,
        combinedCoordinateAnswer
      )
    ) {
      return true;
    }

    return keyedAlternatives.some(alternative =>
      compareTextAnswer(
        uaRaw,
        alternative,
        mode,
        tolerance
      )
    );
  }

  const allowedAnswers = splitPossibleAnswers(caRaw);
  const learnerAnswers = splitLearnerAnswers(uaRaw);
  const inputsToCheck = learnerAnswers.length ? learnerAnswers : [uaRaw];

  for (const rawInput of inputsToCheck) {
    for (const allowed of allowedAnswers) {
      const uNum = parseNumberOrFraction(rawInput);
      const cNum = parseNumberOrFraction(allowed);

      if (mode === "number_tolerance") {
        const tol = Number(tolerance);

        if (
          uNum !== null &&
          cNum !== null &&
          Number.isFinite(tol) &&
          tol >= 0 &&
          numericValuesAreInAcceptableRange(
            uNum,
            cNum,
            allowed,
            tol
          )
        ) {
          return true;
        }
      } else if (uNum !== null && cNum !== null) {
        if (
          numericValuesAreInAcceptableRange(
            uNum,
            cNum,
            allowed
          )
        ) {
          return true;
        }
      }

      const ua = normalizeTextAnswer(rawInput);
      const ca = normalizeTextAnswer(allowed);

      if (mode === "contains") {
        if (ua.includes(ca)) return true;
      } else {
        if (ua === ca) return true;
      }
    }
  }

  return false;
}


function normalizeTypedFieldKey(value, fallback = "") {
  return String(value || fallback || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function normalizeSubmittedTypedValues(answer) {
  const values = [];

  if (Array.isArray(answer?.typedValues)) {
    answer.typedValues.forEach((item, index) => {
      const key = normalizeTypedFieldKey(
        item?.key,
        `answer_${index + 1}`
      );

      if (!key) return;

      values.push({
        key,
        value: String(item?.value ?? item?.answer ?? "").trim(),
      });
    });
  } else if (
    answer?.typedValues &&
    typeof answer.typedValues === "object"
  ) {
    Object.entries(answer.typedValues).forEach(([rawKey, rawValue]) => {
      const key = normalizeTypedFieldKey(rawKey);
      if (!key) return;

      values.push({
        key,
        value: String(rawValue ?? "").trim(),
      });
    });
  }

  if (Array.isArray(answer?.answerFields)) {
    answer.answerFields.forEach((item, index) => {
      const key = normalizeTypedFieldKey(
        item?.key,
        `answer_${index + 1}`
      );

      if (!key) return;

      values.push({
        key,
        value: String(item?.value ?? item?.answer ?? "").trim(),
      });
    });
  }

  const unique = new Map();
  values.forEach((item) => unique.set(item.key, item));

  return [...unique.values()];
}

function normalizeCorrectTypedFields(question) {
  const configuredFields = Array.isArray(question?.answerFields)
    ? question.answerFields
    : [];

  const combinedCorrectText = String(
    question?.correctText ??
    question?.answer ??
    question?.correctAnswer ??
    ""
  ).trim();

  const keyedCorrectValues = new Map();
  const positionalCorrectValues = [];

  combinedCorrectText
    .split("|")
    .map((part) => String(part || "").trim())
    .filter(Boolean)
    .forEach((part, index) => {
      const equalsAt = part.indexOf("=");

      if (equalsAt > 0) {
        const rawKey = part.slice(0, equalsAt).trim();
        const rawValue = part.slice(equalsAt + 1).trim();
        const key = normalizeTypedFieldKey(
          rawKey,
          `answer_${index + 1}`
        );

        if (key) keyedCorrectValues.set(key, rawValue);
        positionalCorrectValues.push(rawValue);
      } else {
        positionalCorrectValues.push(part);
      }
    });

  const keyedAlternatives =
    extractKeyedAcceptedAlternatives(combinedCorrectText);

  return configuredFields
    .map((field, index) => {
      const key = normalizeTypedFieldKey(
        field?.key,
        `answer_${index + 1}`
      );

      let directCorrectAnswer = String(
        field?.correctAnswer ??
        field?.answer ??
        ""
      ).trim();

      if (
        directCorrectAnswer.includes("|") ||
        /^[^=|]+\s*=/.test(directCorrectAnswer)
      ) {
        directCorrectAnswer = "";
      }

      /*
       * If the learner sees one answer box and the stored answer contains
       * answer_1=...|answer_2=...|answer_3=..., those are OR alternatives
       * for one mathematical value, not three required fields.
       */
      const singleFieldAlternatives =
        configuredFields.length === 1 &&
        keyedAlternatives.length > 1
          ? combinedCorrectText
          : "";

      return {
        key,
        prefix: String(
          field?.prefix ??
          field?.label ??
          ""
        ).trim(),
        suffix: String(
          field?.suffix ??
          field?.unit ??
          ""
        ).trim(),
        correctAnswer:
          singleFieldAlternatives ||
          directCorrectAnswer ||
          keyedCorrectValues.get(key) ||
          positionalCorrectValues[index] ||
          "",
      };
    })
    .filter(
      (field) =>
        field.key &&
        String(field.correctAnswer || "").trim()
    );
}

function compareUnorderedTypedAnswer(
  userAnswer,
  correctAnswer,
  tolerance
) {
  const learnerValues = splitLearnerAnswers(userAnswer);
  const correctValues = splitPossibleAnswers(correctAnswer);

  if (
    learnerValues.length === 0 ||
    learnerValues.length !== correctValues.length
  ) {
    return false;
  }

  const used = new Set();

  for (const learnerValue of learnerValues) {
    let matchingIndex = -1;

    for (let index = 0; index < correctValues.length; index += 1) {
      if (used.has(index)) continue;

      if (
        compareTextAnswer(
          learnerValue,
          correctValues[index],
          "exact",
          tolerance
        )
      ) {
        matchingIndex = index;
        break;
      }
    }

    if (matchingIndex < 0) return false;
    used.add(matchingIndex);
  }

  return true;
}


const ALLOWED_EXPRESSION_FUNCTIONS = new Set([
  "abs",
  "acos",
  "acosh",
  "asin",
  "asinh",
  "atan",
  "atanh",
  "ceil",
  "cos",
  "cosh",
  "cbrt",
  "exp",
  "floor",
  "log",
  "log10",
  "max",
  "min",
  "nthRoot",
  "round",
  "sign",
  "sin",
  "sinh",
  "sqrt",
  "tan",
  "tanh",
]);

const BLOCKED_EXPRESSION_SYMBOLS = new Set([
  "constructor",
  "import",
  "createUnit",
  "evaluate",
  "help",
  "map",
  "filter",
  "forEach",
  "print",
  "parser",
  "reviver",
  "simplify",
  "derivative",
]);


/*
 * Typed-answer unit handling
 * --------------------------
 * Units are display metadata and must not make an otherwise correct
 * mathematical answer wrong. The learner may type the configured unit,
 * leave it out, or use common spacing/LaTeX variations.
 */
function normalizeUnitToken(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/\\(?:mathrm|text|operatorname|mathit)\s*\{([^{}]*)\}/g, "$1")
    .replace(/\\,/g, "")
    .replace(/[·∙⋅×]/g, "*")
    .replace(/\^\{([^{}]+)\}/g, "^$1")
    .replace(/[²]/g, "^2")
    .replace(/[³]/g, "^3")
    .replace(/[⁴]/g, "^4")
    .replace(/\s+/g, "");
}

function escapeRegExp(value) {
  return String(value || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function stripConfiguredUnit(value, unitCandidates = []) {
  let answer = String(value ?? "").trim();
  if (!answer) return "";

  const candidates = Array.isArray(unitCandidates)
    ? unitCandidates
    : [unitCandidates];

  const normalizedCandidates = [
    ...new Set(
      candidates
        .flatMap((item) => String(item || "").split("|"))
        .map(normalizeUnitToken)
        .filter(Boolean)
    ),
  ].sort((a, b) => b.length - a.length);

  if (!normalizedCandidates.length) return answer;

  /*
   * Normalise only a temporary copy used for suffix detection. Return the
   * original mathematical part so Math.js still receives the learner's
   * expression rather than a lower-cased display string.
   */
  let compactAnswer = normalizeUnitToken(answer);

  for (const unit of normalizedCandidates) {
    const escaped = escapeRegExp(unit);

    /*
     * Accept:
     *   12 cm, 12cm, 12 \mathrm{cm}, 12 cm^2, 12 cm²
     * but remove the unit only when it is at the end of the answer.
     */
    const endPattern = new RegExp(`${escaped}$`, "i");

    if (!endPattern.test(compactAnswer)) continue;

    compactAnswer = compactAnswer.replace(endPattern, "");

    /*
     * Remove the same suffix from a normalised representation of the
     * original answer. This avoids accidentally removing variables from
     * algebraic expressions unless they exactly match the configured unit.
     */
    let displayNormalised = String(answer)
      .trim()
      .replace(/\\(?:mathrm|text|operatorname|mathit)\s*\{([^{}]*)\}/g, "$1")
      .replace(/\\,/g, "")
      .replace(/\^\{([^{}]+)\}/g, "^$1")
      .replace(/[²]/g, "^2")
      .replace(/[³]/g, "^3")
      .replace(/[⁴]/g, "^4")
      .trim();

    const flexibleUnit = unit
      .split("")
      .map((char) => {
        if (char === "*") return String.raw`(?:\s*[·∙⋅×*]\s*)`;
        if (char === "^") return String.raw`\s*\^\s*`;
        return escapeRegExp(char);
      })
      .join("");

    displayNormalised = displayNormalised.replace(
      new RegExp(String.raw`\s*${flexibleUnit}\s*$`, "i"),
      ""
    );

    return displayNormalised.trim();
  }

  return answer;
}


/* =========================================================
   FLEXIBLE LEARNER MATH ANSWERS
   - Coordinate pairs may use ; , or : separators.
   - Optional point labels / brackets are accepted.
   - Decimal comma is accepted when ; or : separates coordinates.
   - Juxtaposed algebra letters such as xyz are treated as x*y*z.
   ========================================================= */

function splitCoordinateAnswer(value) {
  let raw = String(value ?? "")
    .trim()
    .replace(/\u2212|[–—]/g, "-")
    .replace(/\s+/g, "");

  if (!raw) return null;

  /* Optional point label: E(...), P(...), A(...), etc. */
  raw = raw.replace(/^[A-Za-z][A-Za-z0-9_]*(?=\()/, "");

  /* Accept a missing closing bracket as long as the pair itself is clear. */
  if (raw.startsWith("(")) raw = raw.slice(1);
  if (raw.endsWith(")")) raw = raw.slice(0, -1);

  let separator = null;

  if ((raw.match(/;/g) || []).length === 1) {
    separator = ";";
  } else if ((raw.match(/:/g) || []).length === 1) {
    separator = ":";
  } else if ((raw.match(/,/g) || []).length === 1) {
    separator = ",";
  } else {
    return null;
  }

  const parts = raw.split(separator);
  if (parts.length !== 2 || parts.some((part) => !part)) return null;

  /* With ; or : as the pair separator, commas inside values are decimals. */
  if (separator === ";" || separator === ":") {
    parts[0] = parts[0].replace(/,/g, ".");
    parts[1] = parts[1].replace(/,/g, ".");
  }

  return parts.map((part) => part.trim());
}

function coordinateComponentsEquivalent(left, right) {
  if (compareTextAnswer(left, right, "exact", 0)) return true;

  const leftDecimal = decimalFromAnswer(left);
  const rightDecimal = decimalFromAnswer(right);

  if (leftDecimal && rightDecimal) {
    try {
      return leftDecimal.equals(rightDecimal);
    } catch {}
  }

  return areExpressionsEquivalent(left, right);
}

function coordinateAnswersEquivalent(learnerAnswer, correctAnswer) {
  const learnerPair = splitCoordinateAnswer(learnerAnswer);
  const correctPair = splitCoordinateAnswer(correctAnswer);

  if (!learnerPair || !correctPair) return false;

  return (
    coordinateComponentsEquivalent(learnerPair[0], correctPair[0]) &&
    coordinateComponentsEquivalent(learnerPair[1], correctPair[1])
  );
}

function expandImplicitSingleLetterProducts(value) {
  const protectedNames = new Set([
    "sqrt", "sin", "cos", "tan", "asin", "acos", "atan",
    "sinh", "cosh", "tanh", "log", "ln", "exp", "abs",
    "pi", "theta", "Infinity", "NaN"
  ]);

  return String(value || "").replace(/[A-Za-z]+/g, (word) => {
    if (protectedNames.has(word)) return word;

    /*
     * Educational algebra normally uses single-letter variables.
     * Therefore xyz, zxy, yxz, ab, etc. represent products rather
     * than one multi-letter symbol.
     */
    if (word.length >= 2) {
      return word.split("").join("*");
    }

    return word;
  });
}

function equationRightSide(value) {
  const normalized = normalizeMathExpression(value);
  if (!normalized) return null;

  const matches = [...normalized.matchAll(/(?<![<>=!])=(?!=)/g)];
  if (matches.length !== 1) return null;

  const index = matches[0].index;
  const left = normalized.slice(0, index);
  const right = normalized.slice(index + 1);

  if (!left || !right) return null;
  return { left, right };
}

function prepareTypedAnswerForComparison(value, unitCandidates = []) {
  return stripConfiguredUnit(value, unitCandidates)
    .replace(/\s+$/g, "")
    .trim();
}

function normalizeMathExpression(value) {
  let expression = String(value || "").trim();

  if (!expression) return "";

  expression = expression
    .replace(/\u2212/g, "-")
    .replace(/[×·∙]/g, "*")
    .replace(/÷/g, "/")
    .replace(/π/g, "pi")
    .replace(/√/g, "sqrt")
    .replace(/[–—]/g, "-")
    .replace(/\s+/g, " ")
    .trim();

  /*
   * Basic MathLive/LaTeX conversion.
   * This covers the common Grade 8–12 answer forms generated by
   * fractions, roots, powers and multiplication buttons.
   */
  expression = expression
    .replace(/\\left/g, "")
    .replace(/\\right/g, "")
    .replace(/\\cdot|\\times/g, "*")
    .replace(/\\div/g, "/")
    .replace(/\\pi\b/g, "pi")
    .replace(/\\theta\b/g, "theta")
    .replace(/\\(?:mathrm|text|operatorname|mathit)\s*\{([^{}]*)\}/g, "$1")
    .replace(/\\,/g, "")
    .replace(/\\!/g, "")
    .replace(/[²]/g, "^(2)")
    .replace(/[³]/g, "^(3)")
    .replace(/[⁴]/g, "^(4)");

  let previous = "";

  while (previous !== expression) {
    previous = expression;

    expression = expression.replace(
      /\\frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g,
      "(($1)/($2))"
    );

    expression = expression.replace(
      /\\sqrt\s*\{([^{}]+)\}/g,
      "sqrt($1)"
    );
  }

  expression = expression
    .replace(/\^\{([^{}]+)\}/g, "^($1)")
    .replace(/\{([^{}]+)\}/g, "($1)")
    .replace(/\s+/g, "");

  /* Convert common implicit products: 4xyz -> 4*x*y*z, 3x -> 3*x. */
  expression = expandImplicitSingleLetterProducts(expression)
    .replace(/(\d|\))(?=[A-Za-z(])/g, "$1*")
    .replace(/([A-Za-z]|\))(?=\d)/g, "$1*")
    .replace(/\)(?=[A-Za-z0-9(])/g, ")*");

  return expression;
}

function splitExpressionEquation(value) {
  const expression = normalizeMathExpression(value);

  if (!expression) {
    return {
      isEquation: false,
      expression: "",
    };
  }

  /*
   * Accept a single ordinary equals sign, but do not interpret
   * comparison operators such as <=, >=, == or != as equations.
   */
  const equalsMatches = [...expression.matchAll(/(?<![<>=!])=(?!=)/g)];

  if (equalsMatches.length === 1) {
    const index = equalsMatches[0].index;
    const left = expression.slice(0, index);
    const right = expression.slice(index + 1);

    if (left && right) {
      return {
        isEquation: true,
        expression: `((${left})-(${right}))`,
      };
    }
  }

  return {
    isEquation: false,
    expression,
  };
}

function inspectSafeMathExpression(expression) {
  try {
    const parsed = parseMathExpression(expression);
    const symbols = new Set();

    parsed.traverse((node, path, parent) => {
      if (
        node.isAssignmentNode ||
        node.isFunctionAssignmentNode ||
        node.isBlockNode ||
        node.isAccessorNode ||
        node.isIndexNode ||
        node.isObjectNode ||
        node.isRangeNode ||
        node.isConditionalNode
      ) {
        throw new Error("Unsupported expression structure.");
      }

      if (node.isFunctionNode) {
        const functionName =
          node.fn && node.fn.isSymbolNode
            ? String(node.fn.name || "")
            : "";

        if (!ALLOWED_EXPRESSION_FUNCTIONS.has(functionName)) {
          throw new Error(`Function "${functionName}" is not allowed.`);
        }
      }

      if (node.isSymbolNode) {
        const name = String(node.name || "");

        const isFunctionIdentifier =
          parent &&
          parent.isFunctionNode &&
          parent.fn === node;

        if (isFunctionIdentifier) return;

        if (
          !/^[A-Za-z][A-Za-z0-9_]*$/.test(name) ||
          BLOCKED_EXPRESSION_SYMBOLS.has(name)
        ) {
          throw new Error(`Symbol "${name}" is not allowed.`);
        }

        if (!["pi", "e", "i", "Infinity", "NaN"].includes(name)) {
          symbols.add(name);
        }
      }
    });

    return {
      safe: true,
      parsed,
      symbols: [...symbols].sort(),
    };
  } catch {
    return {
      safe: false,
      parsed: null,
      symbols: [],
    };
  }
}

function expressionValuesAreClose(left, right) {
  if (
    typeof left !== "number" ||
    typeof right !== "number" ||
    !Number.isFinite(left) ||
    !Number.isFinite(right)
  ) {
    return false;
  }

  const difference = Math.abs(left - right);
  const scale = Math.max(1, Math.abs(left), Math.abs(right));

  return difference <= 1e-9 * scale;
}

function compareExpressionsBySubstitution(
  learnerExpression,
  correctExpression,
  symbols
) {
  const testValues = [
    -7.25,
    -4,
    -2.5,
    -1,
    -0.25,
    0.5,
    1.25,
    2,
    3.5,
    6,
  ];

  let successfulChecks = 0;

  for (let testIndex = 0; testIndex < testValues.length; testIndex += 1) {
    const scope = {};

    symbols.forEach((symbol, symbolIndex) => {
      const base = testValues[
        (testIndex + symbolIndex * 3) % testValues.length
      ];

      scope[symbol] = base + symbolIndex * 0.375;
    });

    try {
      const learnerValue = evaluateMathExpression(
        learnerExpression,
        scope
      );

      const correctValue = evaluateMathExpression(
        correctExpression,
        scope
      );

      if (
        typeof learnerValue !== "number" ||
        typeof correctValue !== "number" ||
        !Number.isFinite(learnerValue) ||
        !Number.isFinite(correctValue)
      ) {
        continue;
      }

      if (!expressionValuesAreClose(learnerValue, correctValue)) {
        return false;
      }

      successfulChecks += 1;
    } catch {
      /*
       * The selected values may be outside the expression domain,
       * for example division by zero or a negative square root.
       */
    }
  }

  return successfulChecks >= 4;
}

function areExpressionsEquivalent(learnerAnswer, correctAnswer) {
  try {
    const learnerPrepared = splitExpressionEquation(learnerAnswer);
    const correctPrepared = splitExpressionEquation(correctAnswer);

    if (
      !learnerPrepared.expression ||
      !correctPrepared.expression ||
      learnerPrepared.isEquation !== correctPrepared.isEquation
    ) {
      return false;
    }

    const learnerInspection = inspectSafeMathExpression(
      learnerPrepared.expression
    );

    const correctInspection = inspectSafeMathExpression(
      correctPrepared.expression
    );

    if (!learnerInspection.safe || !correctInspection.safe) {
      return false;
    }

    const allSymbols = [
      ...new Set([
        ...learnerInspection.symbols,
        ...correctInspection.symbols,
      ]),
    ].sort();

    /*
     * First try symbolic simplification of learner - correct.
     */
    try {
      const difference = simplifyMathExpression(
        `((${learnerPrepared.expression})-(${correctPrepared.expression}))`
      );

      if (difference.toString() === "0") {
        return true;
      }

      if (allSymbols.length === 0) {
        const numericDifference = Number(
          evaluateMathExpression(difference.toString())
        );

        if (
          Number.isFinite(numericDifference) &&
          Math.abs(numericDifference) <= 1e-12
        ) {
          return true;
        }
      }
    } catch {
      /*
       * Continue to deterministic substitution when symbolic
       * simplification cannot complete the proof.
       */
    }

    if (allSymbols.length === 0) {
      try {
        const learnerValue = evaluateMathExpression(
          learnerPrepared.expression
        );

        const correctValue = evaluateMathExpression(
          correctPrepared.expression
        );

        return expressionValuesAreClose(
          learnerValue,
          correctValue
        );
      } catch {
        return false;
      }
    }

    return compareExpressionsBySubstitution(
      learnerPrepared.expression,
      correctPrepared.expression,
      allSymbols
    );
  } catch {
    return false;
  }
}

function decimalFromAnswer(value) {
  const normalized = normalizeMathExpression(
    String(value ?? "").replace(/,/g, ".")
  );

  if (!normalized) return null;

  try {
    if (/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized)) {
      return new Decimal(normalized);
    }

    const fractionMatch = normalized.match(
      /^\(?([+-]?(?:\d+(?:\.\d*)?|\.\d+))\)?\/\(?([+-]?(?:\d+(?:\.\d*)?|\.\d+))\)?$/
    );

    if (fractionMatch) {
      const denominator = new Decimal(fractionMatch[2]);

      if (denominator.isZero()) return null;

      return new Decimal(fractionMatch[1]).div(denominator);
    }

    /*
     * Permit constant numeric expressions such as sqrt(4), 2^3 and
     * 0.1+0.2 after the same safety inspection used for expressions.
     */
    const prepared = splitExpressionEquation(normalized);

    if (prepared.isEquation) return null;

    const inspection = inspectSafeMathExpression(prepared.expression);

    if (!inspection.safe || inspection.symbols.length > 0) {
      return null;
    }

    const evaluated = evaluateMathExpression(prepared.expression);

    if (typeof evaluated !== "number" || !Number.isFinite(evaluated)) {
      return null;
    }

    return new Decimal(String(evaluated));
  } catch {
    return null;
  }
}

function compareDecimalWithTolerance(
  learnerAnswer,
  correctAnswer,
  tolerance = 0
) {
  const learner = decimalFromAnswer(learnerAnswer);
  const correct = decimalFromAnswer(correctAnswer);
  if (!learner || !correct) return false;

  try {
    const configuredTolerance = Number.isFinite(Number(tolerance))
      ? Math.max(0, Number(tolerance))
      : 0;

    const acceptableRange = getNumericAcceptableRange(
      correctAnswer,
      configuredTolerance
    );

    /*
     * Standard decimal equivalence:
     * 4566.2 = 4566.20, comma/dot variants, etc.
     */
    if (
      learner
        .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
        .equals(
          correct.toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
        )
    ) {
      return true;
    }

    /*
     * MAIN-WHOLE-NUMBER ACCEPTANCE
     *
     * If the official answer contains a decimal part, allow a learner to
     * enter the main whole-number amount without the decimal portion.
     *
     * Example:
     *   official: 4566.20
     *   accepted: 4566
     *
     * This is deliberately narrow:
     * - the learner must have entered a whole number;
     * - that whole number must equal the integer part of the correct answer.
     *
     * Decimal attempts still use the normal configured tolerance below,
     * so this does not make all decimal answers broadly loose.
     */
    const learnerRaw = String(learnerAnswer ?? "")
      .trim()
      .replace(/\s+/g, "")
      .replace(",", ".");

    const correctRaw = String(correctAnswer ?? "")
      .trim()
      .replace(/\s+/g, "")
      .replace(",", ".");

    const learnerEnteredWholeNumber = /^[-+]?\d+$/.test(learnerRaw);
    const correctContainsDecimal =
      /^[-+]?\d+\.\d+$/.test(correctRaw) &&
      !correct.equals(correct.trunc());

    if (
      learnerEnteredWholeNumber &&
      correctContainsDecimal &&
      learner.equals(correct.trunc())
    ) {
      return true;
    }

    /*
     * Existing configured/flexible tolerance remains in place for decimal
     * responses. This keeps answers such as 9.13–9.20 support where the quiz
     * has an appropriate tolerance, without weakening unrelated questions.
     */
    const difference = learner.minus(correct);

    return (
      difference.greaterThanOrEqualTo(
        new Decimal(acceptableRange.lower).negated()
      ) &&
      difference.lessThanOrEqualTo(
        new Decimal(acceptableRange.upper)
      )
    );
  } catch {
    return false;
  }
}

function numericCandidatesFromStoredAnswer(value) {
  const raw = String(value ?? "").trim();
  if (!raw) return [];

  const candidates = [];
  const push = item => {
    const text = String(item ?? "").trim();
    if (!text) return;
    const numeric = decimalFromAnswer(text);
    if (!numeric) return;
    if (!candidates.some(existing => {
      try { return existing.equals(numeric); } catch { return false; }
    })) {
      candidates.push(numeric);
    }
  };

  raw.split("|").forEach(part => {
    const piece = String(part || "").trim();
    if (!piece) return;
    const equalsParts = piece.split("=").map(x => x.trim()).filter(Boolean);
    if (equalsParts.length > 1) equalsParts.slice(1).forEach(push);
    else push(piece);
  });

  if (!raw.includes("|") && raw.includes("=")) {
    raw.split("=").slice(1).forEach(push);
  }

  push(raw);
  return candidates;
}

function compareTypedAnswerValue(
  userAnswer,
  correctAnswer,
  mode,
  tolerance,
  unitCandidates = []
) {
  /*
   * Universal numeric equivalence across all supported storage shapes.
   * A learner fraction/decimal is compared against every safe numeric value
   * present in the stored answer before text/expression handling begins.
   */
  const learnerNumericCandidate = decimalFromAnswer(userAnswer);
  if (learnerNumericCandidate) {
    const correctNumericCandidates = numericCandidatesFromStoredAnswer(correctAnswer);
    if (correctNumericCandidates.some(candidate => {
      try { return learnerNumericCandidate.equals(candidate); } catch { return false; }
    })) {
      return true;
    }
  }

  /*
   * If one stored correct answer contains keyed alternatives such as
   * answer_1=1/2|answer_2=0.5|answer_3=0,5, accept the learner when ANY
   * alternative is mathematically equivalent.
   */
  const keyedAlternatives =
    extractKeyedAcceptedAlternatives(correctAnswer);

  if (keyedAlternatives.length > 0) {
    return keyedAlternatives.some(alternative =>
      compareTypedAnswerValue(
        userAnswer,
        alternative,
        mode,
        tolerance,
        unitCandidates
      )
    );
  }

  const learnerValue = prepareTypedAnswerForComparison(
    userAnswer,
    unitCandidates
  );

  const correctValue = prepareTypedAnswerForComparison(
    correctAnswer,
    unitCandidates
  );

  const normalizedMode = String(mode || "exact")
    .toLowerCase()
    .trim();

  /*
   * First compare pure numerical values mathematically.
   *
   * Examples that MUST be identical:
   *   75/150 = 1/2 = 0.5 = 0,5
   *   \\frac{75}{150} = \\frac{1}{2}
   */
  const learnerNumeric = decimalFromAnswer(learnerValue);
  const correctNumeric = decimalFromAnswer(correctValue);

  if (learnerNumeric && correctNumeric) {
    try {
      /*
       * Universal mathematical equivalence for fractions/decimals.
       * Decimal.js compares the evaluated values, so simplification is
       * irrelevant: 75/150, 1/2, 0.5 and 0,5 are the same answer.
       */
      if (learnerNumeric.equals(correctNumeric)) {
        return true;
      }
    } catch {}
  }

  /* Coordinate notation is presentation-flexible but value-strict. */
  if (coordinateAnswersEquivalent(learnerValue, correctValue)) {
    return true;
  }

  /*
   * If one response includes "y =" (or another single equation label) and
   * the other gives only the equivalent right-hand expression, accept the
   * mathematical content. This supports answers such as:
   *   y = 4xyz - 3x
   *   4yxz - 3x
   */
  const learnerEquation = equationRightSide(learnerValue);
  const correctEquation = equationRightSide(correctValue);

  if (learnerEquation && !correctEquation) {
    if (areExpressionsEquivalent(learnerEquation.right, correctValue)) return true;
  }

  if (!learnerEquation && correctEquation) {
    if (areExpressionsEquivalent(learnerValue, correctEquation.right)) return true;
  }

  if (normalizedMode === "unordered") {
    return compareUnorderedTypedAnswer(
      learnerValue,
      correctValue,
      tolerance
    );
  }

  if (normalizedMode === "expression") {
    /*
     * Math.js compares meaning rather than formatting. This accepts, for
     * example, 6x²y, 6x^2y, 6*x^2*y and the simplified form of an
     * equivalent expression.
     */
    return areExpressionsEquivalent(
      learnerValue,
      correctValue
    );
  }

  if (normalizedMode === "number_tolerance") {
    return compareDecimalWithTolerance(
      learnerValue,
      correctValue,
      tolerance
    );
  }

  /*
   * Even an old quiz saved as "exact" may contain mathematical notation.
   * Try the normal exact/text comparison first, then safely fall back to
   * expression equivalence. This prevents formatting-only false negatives
   * without weakening ordinary word-answer marking.
   */
  if (
    compareTextAnswer(
      learnerValue,
      correctValue,
      normalizedMode,
      tolerance
    )
  ) {
    return true;
  }

  const looksMathematical =
    /[0-9+\-*/^=()[\]{}\\]|[A-Za-z]\d|\d[A-Za-z]|[²³⁴√π×÷]/.test(
      `${learnerValue}${correctValue}`
    );

  return looksMathematical
    ? areExpressionsEquivalent(learnerValue, correctValue)
    : false;
}


/*
 * Development sanity checks for typed-answer equivalence.
 * These do not run automatically in production; they document the expected
 * authoritative server-marking behaviour.
 *
 * compareTypedAnswerValue("75/150", "answer_1=1/2|answer_2=0.5|answer_3=0,5", "exact", 0) === true
 * compareTypedAnswerValue("\\frac{75}{150}", "1/2", "exact", 0) === true
 * compareTypedAnswerValue("-2", "m=-2", "exact", 0) === true
 */

app.post("/api/results", authRequired, async (req, res) => {
  try {
    const { quizId, answers, timeTakenSeconds } = req.body;

    if (!quizId || !Array.isArray(answers)) {
      return res.status(400).json({ message: "quizId and answers are required." });
    }

    const userId = req.user.userId;

    const me = await User.findById(userId).select("role grade accountType userCategory onboardingCompleted emailVerified" + PO_ENTITLEMENT_FIELDS);
    if (!me) return res.status(401).json({ message: "User not found" });

    const isAdminAttemptUser = isPrivilegedRole(me.role);

    if (!isAdminAttemptUser) {
      const existing = await Result.findOne({ userId, quizId }).select("_id");
      if (existing) return res.status(409).json({ message: "Already attempted" });
    }

    let attemptNo = 1;
    if (isAdminAttemptUser) {
      const prev = await Result.countDocuments({ userId, quizId, isAdminAttempt: true });
      attemptNo = prev + 1;
    }

    const quiz = await Quiz.findById(quizId);
    if (!quiz) return res.status(404).json({ message: "Assessment not found" });

    if (!canManageQuizzes(me.role)) {
      const all = quiz.isForAllLearners === true || String(quiz.audience || "").toLowerCase() === "all" || normalizeAssessmentContentType(quiz.contentType) === "weeklyChallenge";
      if (!(canBrowseGrades(me) && normalizeAssessmentContentType(quiz.contentType) === "quiz" && Number(quiz.grade)>=8 && Number(quiz.grade)<=12 && !quiz.isFrozen) && !all && Number(quiz.grade) !== Number(me.grade)) return res.status(403).json({ message: "Not allowed" });
      if (poRequiresPremium(quiz) && !poHasPaidAccess(me)) return res.status(403).json({ message: "Upgrade to Premium to access this assessment." });
    }
    if (isUnavailableBySchedule(quiz)) {
      return res.status(403).json({ message: "This assessment is currently unavailable." });
    }

    const qs = Array.isArray(quiz.questions) ? quiz.questions : [];
    if (!qs.length) return res.status(400).json({ message: "Assessment has no questions." });

    const gradedQs = qs.filter((q) => String(q.type || "mcq").toLowerCase() !== "note");
    const totalPoints = gradedQs.reduce((sum, q) => sum + (Number(q.points) || 1), 0);

    let scorePoints = 0;

    /*
     * A learner may check a question, retry it, and submit another answer.
     * The request can therefore contain more than one entry for the same
     * questionIndex. Overwriting the Map entry as we move through the array
     * guarantees that only the learner's LAST attempt is marked and saved.
     */
    const lastAnswerByQuestion = new Map();

    answers.forEach((answer) => {
      const questionIndex = Number(answer?.questionIndex);
      if (!Number.isInteger(questionIndex) || questionIndex < 0) return;
      lastAnswerByQuestion.set(questionIndex, answer);
    });

    const savedAnswers = qs.map((q, i) => {
      const type = String(q.type || "mcq").toLowerCase();

      const hint = q.hint || "";
      const questionText = q.text || "";
      const options = Array.isArray(q.options) ? q.options : [];
      const qPoints = type === "note" ? 0 : Number(q.points) || 1;
      const solution = String(q.solution || "").trim();

      const ans = lastAnswerByQuestion.get(i) || {};

      if (type === "note") {
        return {
          questionIndex: i,
          type: "note",
          points: 0,
          earnedPoints: 0,
          chosenIndex: -1,
          correctIndex: -1,
          isMultiSelect: false,
          chosenIndexes: [],
          correctIndexes: [],
          textAnswer: "",
          correctText: "",
          hint: "",
          solution: "",
          answerMode: "case-insensitive",
          tolerance: null,
          roundTo: null,
          isCorrect: false,
          questionText,
          options: [],
        };
      }

      if (type === "dropdown") {
        const selectedValue = cleanSpaces(
          ans.dropdownAnswer ??
          ans.selectedValue ??
          ans.textAnswer ??
          ans.value ??
          ans.answer ??
          ""
        );
        const correctText = cleanSpaces(q.correctText || "");
        const isCorrect = selectedValue === correctText && correctText.length > 0;
        const earned = isCorrect ? qPoints : 0;
        scorePoints += earned;

        return {
          questionIndex: i,
          type: "dropdown",
          points: qPoints,
          earnedPoints: earned,
          chosenIndex: -1,
          correctIndex: -1,
          isMultiSelect: false,
          chosenIndexes: [],
          correctIndexes: [],
          textAnswer: selectedValue,
          correctText,
          typedValues: [],
          correctTypedValues: [],
          answerFields: [],
          instruction: String(q.instruction || "").trim(),
          answerPrefix: "",
          answerSuffix: "",
          unit: "",
          hint,
          solution,
          answerMode: "exact",
          tolerance: null,
          roundTo: null,
          isCorrect,
          questionText,
          options,
        };
      }

      if (type === "fill") {
        const correctValues = normalizeFillAnswers(q.fillAnswers || []);
        const submittedValues = normalizeSubmittedFillValues(ans);
        const mode = String(q.textAnswerMode || "exact").toLowerCase().trim();
        const tolerance = Number(q.numberTolerance ?? 0);

        const checkedFields = correctValues.map((correctAnswer, index) => {
          const learnerValue = String(submittedValues[index] ?? "").trim();
          const fieldIsCorrect = compareTypedAnswerValue(
            learnerValue,
            correctAnswer,
            mode,
            tolerance
          );

          return {
            key: `blank_${index + 1}`,
            prefix: "",
            suffix: "",
            value: learnerValue,
            correctAnswer,
            isCorrect: fieldIsCorrect,
          };
        });

        const correctCount = checkedFields.filter((field) => field.isCorrect).length;
        const isCorrect =
          checkedFields.length > 0 && correctCount === checkedFields.length;

        let earned = 0;
        if (isCorrect) {
          earned = qPoints;
        } else if (q.allowPartialMarks !== false && checkedFields.length > 0) {
          earned = Number(
            ((qPoints * correctCount) / checkedFields.length).toFixed(2)
          );
        }

        scorePoints += earned;

        return {
          questionIndex: i,
          type: "fill",
          points: qPoints,
          earnedPoints: earned,
          chosenIndex: -1,
          correctIndex: -1,
          isMultiSelect: false,
          chosenIndexes: [],
          correctIndexes: [],
          textAnswer: submittedValues.join("|"),
          correctText: correctValues.join("|"),
          typedValues: checkedFields.map((field) => ({
            key: field.key,
            value: field.value,
          })),
          correctTypedValues: checkedFields.map((field) => ({
            key: field.key,
            value: field.correctAnswer,
          })),
          answerFields: checkedFields,
          instruction: String(q.instruction || "").trim(),
          answerPrefix: "",
          answerSuffix: "",
          unit: "",
          hint,
          solution,
          answerMode: mode,
          tolerance:
            mode === "number_tolerance" && Number.isFinite(tolerance)
              ? tolerance
              : null,
          roundTo: null,
          isCorrect,
          questionText,
          options: [],
        };
      }

      if (type === "text") {
        const correctFields = normalizeCorrectTypedFields(q);
        const submittedFields = normalizeSubmittedTypedValues(ans);

        const mode = String(q.textAnswerMode || "exact")
          .toLowerCase()
          .trim();

        const tol = Number(q.numberTolerance ?? 0);

        /*
         * Multiple typed-answer fields:
         * simultaneous equations, coordinates, matrices,
         * turning points and other multi-value questions.
         */
        if (correctFields.length > 0) {
          const submittedMap = new Map(
            submittedFields.map((field) => [
              field.key,
              field.value,
            ])
          );

          /*
           * Exact key matching is preferred. Positional fallback keeps
           * older quizzes working when their saved keys are answer_1,
           * answer_2, etc. but the current quiz fields use custom keys.
           *
           * This works for any number of required fields, including four
           * or more answers. Every required field must be correct before
           * the question receives its marks.
           */
          const checkedFields = correctFields.map((field, index) => {
            const exactValue = submittedMap.has(field.key)
              ? submittedMap.get(field.key)
              : undefined;

            const positionalValue =
              submittedFields[index]?.value;

            const learnerValue = String(
              exactValue ??
              positionalValue ??
              ""
            ).trim();

            const fieldIsCorrect = compareTypedAnswerValue(
              learnerValue,
              field.correctAnswer,
              mode,
              tol,
              [
                field.suffix,
                q.unit,
                q.answerSuffix,
              ]
            );

            return {
              key: field.key,
              prefix: field.prefix,
              suffix: field.suffix,
              value: learnerValue,
              correctAnswer: field.correctAnswer,
              isCorrect: fieldIsCorrect,
            };
          });

          const isCorrect =
            checkedFields.length > 0 &&
            checkedFields.every((field) => field.isCorrect);

          const earned = isCorrect ? qPoints : 0;
          scorePoints += earned;

          const textAnswer = checkedFields
            .map((field) => `${field.key}=${field.value}`)
            .join("|");

          const correctText = checkedFields
            .map(
              (field) =>
                `${field.key}=${field.correctAnswer}`
            )
            .join("|");

          return {
            questionIndex: i,
            type: "text",
            points: qPoints,
            earnedPoints: earned,
            chosenIndex: -1,
            correctIndex: -1,
            isMultiSelect: false,
            chosenIndexes: [],
            correctIndexes: [],

            // Backward compatibility
            textAnswer,
            correctText,

            // Universal typed-answer values
            typedValues: checkedFields.map((field) => ({
              key: field.key,
              value: field.value,
            })),

            correctTypedValues: checkedFields.map((field) => ({
              key: field.key,
              value: field.correctAnswer,
            })),

            answerFields: checkedFields,

            instruction: String(q.instruction || "").trim(),
            answerPrefix: String(q.answerPrefix || "").trim(),
            answerSuffix: String(
              q.answerSuffix || q.unit || ""
            ).trim(),
            unit: String(
              q.unit || q.answerSuffix || ""
            ).trim(),

            hint,
            solution,
            answerMode: mode,
            tolerance:
              mode === "number_tolerance" &&
              Number.isFinite(tol)
                ? tol
                : null,
            roundTo: null,
            isCorrect,
            questionText,
            options: [],
          };
        }

        /*
         * Normal single typed answer.
         */
        const userText = cleanSpaces(
          ans.textAnswer ??
          ans.value ??
          ans.answer ??
          ""
        );

        const correctText = cleanSpaces(q.correctText || "");

        const isCorrect = compareTypedAnswerValue(
          userText,
          correctText,
          mode,
          tol,
          [
            q.unit,
            q.answerSuffix,
          ]
        );

        const earned = isCorrect ? qPoints : 0;
        scorePoints += earned;

        return {
          questionIndex: i,
          type: "text",
          points: qPoints,
          earnedPoints: earned,
          chosenIndex: -1,
          correctIndex: -1,
          isMultiSelect: false,
          chosenIndexes: [],
          correctIndexes: [],
          textAnswer: userText,
          correctText,

          typedValues: [],
          correctTypedValues: [],
          answerFields: [],

          instruction: String(q.instruction || "").trim(),
          answerPrefix: String(q.answerPrefix || "").trim(),
          answerSuffix: String(
            q.answerSuffix || q.unit || ""
          ).trim(),
          unit: String(
            q.unit || q.answerSuffix || ""
          ).trim(),

          hint,
          solution,
          answerMode: mode,
          tolerance:
            mode === "number_tolerance" &&
            Number.isFinite(tol)
              ? tol
              : null,
          roundTo: null,
          isCorrect,
          questionText,
          options: [],
        };
      }

      const correctIndexes = normalizeIndexArray(q.correctIndexes || []);
      const multiByCorrects = correctIndexes.length > 1;
      const isMultiSelect = Boolean(q.isMultiSelect) || multiByCorrects;

      let isCorrect = false;
      let chosenIndex = -1;
      let correctIndex = Number.isInteger(Number(q.correctIndex)) ? Number(q.correctIndex) : -1;
      let chosenIndexes = [];
      let correctIndexesSnap = correctIndexes;

      if (isMultiSelect) {
        chosenIndexes = normalizeIndexArray(ans.chosenIndexes || []);
        isCorrect = isMultiMcqCorrect(chosenIndexes, correctIndexes);
        chosenIndex = chosenIndexes.length ? chosenIndexes[0] : -1;
        correctIndex = correctIndexes.length ? correctIndexes[0] : -1;
      } else {
        chosenIndex = Number.isFinite(Number(ans.chosenIndex)) ? Number(ans.chosenIndex) : -1;
        correctIndex = Number.isFinite(Number(q.correctIndex)) ? Number(q.correctIndex) : -1;
        isCorrect = chosenIndex === correctIndex && correctIndex >= 0;
        chosenIndexes = chosenIndex >= 0 ? [chosenIndex] : [];
        correctIndexesSnap = correctIndex >= 0 ? [correctIndex] : [];
      }

      const earned = isCorrect ? qPoints : 0;
      scorePoints += earned;

      return {
        questionIndex: i,
        type: "mcq",
        points: qPoints,
        earnedPoints: earned,
        chosenIndex,
        correctIndex,
        isMultiSelect,
        chosenIndexes,
        correctIndexes: correctIndexesSnap,
        textAnswer: "",
        correctText: "",
        hint,
        solution,
        answerMode: "case-insensitive",
        tolerance: null,
        roundTo: null,
        isCorrect,
        questionText,
        options,
      };
    });

    const percent = totalPoints > 0 ? Math.round((scorePoints / totalPoints) * 100) : 0;
    const status = percent >= 50 ? "PASS" : "FAIL";

    const saved = await Result.create({
      userId,
      quizId,
      grade: quiz.grade,
      topic: quiz.topic || "General",
      title: quiz.title || "Assessment",
      instructions: String(quiz.assessmentInstructions || quiz.instructions || "").trim(),
      paper: quiz.paper || "paper1",
      score: scorePoints,
      total: totalPoints,
      percent,
      status,
      answers: savedAnswers,
      timeTakenSeconds: Number(timeTakenSeconds) || 0,
      isAdminAttempt: isAdminAttemptUser,
      attemptNo,
      attemptedAt: new Date(),
    });

    return res.status(201).json({
      message: "Saved",
      score: scorePoints,
      total: totalPoints,
      percent,
      status,
      resultId: saved._id,
    });
  } catch (e) {
    if (String(e?.code) === "11000") {
      return res.status(409).json({ message: "Already attempted" });
    }
    console.error("POST /api/results error:", e);
    return res.status(500).json({ message: "Could not save attempt. Please try again." });
  }
});

app.get("/api/results/my", authRequired, async (req, res) => {
  try {
    const userId = req.user.userId;

    const results = await Result.find({ userId }).sort({ createdAt: -1 });

    // Fetch only the assessment codes for quizzes this learner has attempted.
    const quizIds = [...new Set(results.map(r => String(r.quizId || "")).filter(Boolean))];
    const assessmentRows = quizIds.length
      ? await Quiz.find({ _id: { $in: quizIds } }).select("_id assessmentCode").lean()
      : [];
    const assessmentCodes = new Map(assessmentRows.map(q => [String(q._id), String(q.assessmentCode || "")]));

    const resultsWithRank = await Promise.all(results.map(async (r) => {
      const all = await Result.find({ quizId: r.quizId }).sort({
        percent: -1,
        timeTakenSeconds: 1,
        createdAt: 1
      });

      let rank = 1;
      let prevScore = null;
      let actualRank = null;

      for (let i = 0; i < all.length; i++) {
        if (all[i].percent !== prevScore) {
          rank = i + 1;
        }

        if (String(all[i]._id) === String(r._id)) {
          actualRank = rank;
          break;
        }

        prevScore = all[i].percent;
      }

      return {
        ...r.toObject(),
        assessmentCode: assessmentCodes.get(String(r.quizId)) || "",
        rank: actualRank,
        totalStudents: all.length
      };
    }));

    return res.json(resultsWithRank);
  } catch (err) {
    console.error("GET /api/results/my error:", err.message);
    return res.status(500).json({ message: "Server error" });
  }
});

/* ------------------ PASSWORD RESET (OTP) ------------------ */

app.post("/api/forgot-password-otp", async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ message: "Email is required." });

    const cleanEmail = String(email).toLowerCase().trim();
    const user = await User.findOne({ email: cleanEmail });

    if (!user) return res.json({ message: "If the email exists, a reset code has been sent." });

    const otp = makeOtp6();
    const otpHash = hashToken(otp);

    user.resetPasswordTokenHash = otpHash;
    user.resetPasswordExpires = new Date(Date.now() + 10 * 60 * 1000);
    await user.save();

    await sendEmail({
      to: user.email,
      subject: "Practice Online | Password reset code",
      text: `Your password reset code is: ${otp}. It expires in 10 minutes. Please do not share this code. If you did not request a password reset, you can ignore this email.\n\nKind regards,\nPractice Online Team`,
      html: `
        <div style="font-family:Arial,sans-serif; line-height:1.6;">
          <p>Use the following code to reset your Practice Online password:</p>
          <p style="font-size:26px; font-weight:800; letter-spacing:3px;">${otp}</p>
          <p>This code expires in 10 minutes. Do not share it with anyone.</p><p>If you did not request a password reset, you can ignore this email.</p><p>Kind regards,<br>Practice Online Team</p>
        </div>
      `,
    });

    return res.json({ message: "If the email exists, a reset code has been sent." });
  } catch (err) {
    console.error("forgot-password-otp error:", err.message);
    return res.status(500).json({ message: "Server error" });
  }
});

app.post("/api/reset-password-otp", async (req, res) => {
  try {
    const { email, code, newPassword } = req.body;

    if (!email || !code || !newPassword) {
      return res.status(400).json({ message: "Email, code, and new password are required." });
    }

    if (String(newPassword).length < 6) {
      return res.status(400).json({ message: "Password must be at least 6 characters." });
    }

    const cleanEmail = String(email).toLowerCase().trim();
    const user = await User.findOne({ email: cleanEmail });

    if (!user) return res.status(400).json({ message: "Invalid or expired code." });

    const codeHash = hashToken(String(code).trim());
    const isExpired =
      !user.resetPasswordExpires || user.resetPasswordExpires.getTime() < Date.now();
    const isMatch = user.resetPasswordTokenHash && user.resetPasswordTokenHash === codeHash;

    if (!isMatch || isExpired) {
      return res.status(400).json({ message: "Invalid or expired code." });
    }

    user.passwordHash = await bcrypt.hash(newPassword, 10);
    user.resetPasswordTokenHash = null;
    user.resetPasswordExpires = null;
    await user.save();

    return res.json({ message: "Password updated. You can login now." });
  } catch (err) {
    console.error("reset-password-otp error:", err.message);
    return res.status(500).json({ message: "Server error" });
  }
});

/* ------------------ PAYFAST ------------------ */

// Sandbox only: use a separate test database, never production learner data.
const PO_PRICE = 99;
const PaymentConfirmationNotice = mongoose.models.PaymentConfirmationNotice || mongoose.model("PaymentConfirmationNotice", new mongoose.Schema({
  recipient: { type: String, required: true },
  subject: { type: String, required: true },
  body: { type: String, required: true },
  nextAttemptAt: { type: Date, default: Date.now, index: true },
  lockedUntil: { type: Date, default: null },
  attempts: { type: Number, default: 0 }
}, { timestamps: true }));

// South Africa observes UTC+02:00 year-round. Preserve local clock time,
// clamping to the last valid day of the following calendar month.
function addOneSouthAfricanCalendarMonth(value) {
  const offset = 2 * 60 * 60 * 1000;
  const local = new Date(new Date(value).getTime() + offset);
  if (!Number.isFinite(local.getTime())) throw new Error("Invalid subscription date");
  const day = local.getUTCDate();
  local.setUTCDate(1);
  local.setUTCMonth(local.getUTCMonth() + 1);
  const last = new Date(local.getTime());
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  local.setUTCDate(Math.min(day, last.getUTCDate()));
  return new Date(local.getTime() - offset);
}
const poSandboxEnabled = () => PAYFAST_MODE && process.env.PAYFAST_ENABLE_SANDBOX === "true" && !!PAYFAST_MERCHANT_ID && !!PAYFAST_MERCHANT_KEY && !!PAYFAST_PASSPHRASE && !!APP_URL && !!API_URL && !!process.env.PAYFAST_TEST_EMAIL;
// One sandbox subscription per learner; pending checkout requires reconciliation before retry.
const PORecurring = mongoose.models.PORecurring || mongoose.model("PORecurring", new mongoose.Schema({
  _id: mongoose.Schema.Types.ObjectId, reference: {type:String,required:true},
  token: {type:String,select:false}, state: {type:String,enum:["pending","active","cancelled"],default:"pending"},
  billingDay: Number, firstBillingDate: String, nextExpectedAt: Date
}, {timestamps:true}));
const PORecurringReceipt = mongoose.models.PORecurringReceipt || mongoose.model("PORecurringReceipt", new mongoose.Schema({
  _id: String, userId: mongoose.Schema.Types.ObjectId
}, {timestamps:true}));
function poAnchorMonth(value, day) {
  const offset=7200000, local=new Date(new Date(value).getTime()+offset);
  local.setUTCDate(1); local.setUTCMonth(local.getUTCMonth()+1);
  const last=new Date(local);last.setUTCMonth(last.getUTCMonth()+1,0);
  local.setUTCDate(Math.min(day,last.getUTCDate()));return new Date(local.getTime()-offset);
}
function poLocalDate(value){return new Date(new Date(value).getTime()+7200000).toISOString().slice(0,10);}
async function poSubscriptionApi(token, action, method) {
  if(!poSandboxEnabled() || !/^[a-f0-9-]{36}$/i.test(token)) throw Error("Invalid sandbox subscription");
  const headers={"merchant-id":PAYFAST_MERCHANT_ID,version:"v1",timestamp:new Date(Date.now()+7200000).toISOString().slice(0,19)+"+02:00"};
  const fields={...headers,passphrase:PAYFAST_PASSPHRASE};
  headers.signature=crypto.createHash("md5").update(Object.keys(fields).sort().map(k=>k+"="+pfEncode(fields[k])).join("&")).digest("hex");
  const response=await fetch("https://api.payfast.co.za/subscriptions/"+encodeURIComponent(token)+"/"+action+"?testing=true",{method,headers,signal:AbortSignal.timeout(15000),redirect:"error"});
  const data=await response.json();
  if(!response.ok||data.status!=="success"||Number(data.code)!==200)throw Error("PayFast subscription request not confirmed");
  return data.data?.response;
}
/* Paystack: separated sandbox/live checkout; explicit pilot and public sales flags. */
const poEnv = key => String(process.env[key] || '').trim();
const poTestEmail = () => (poEnv('PAYMENT_TEST_EMAIL') || poEnv('PAYFAST_TEST_EMAIL')).toLowerCase();
const poPaystackKey = mode => mode==='live'?poEnv('PAYSTACK_LIVE_SECRET_KEY'):poEnv('PAYSTACK_SECRET_KEY');
const poPaystackConfigured = (mode='test') => mode==='live'
  ? /^sk_live_/.test(poPaystackKey('live')) && /^PLN_[a-z0-9]+$/i.test(poEnv('PAYSTACK_LIVE_PLAN_CODE'))
  : mode==='test' && poEnv('PAYSTACK_MODE')==='test' && /^sk_test_/.test(poPaystackKey('test')) && /^PLN_[a-z0-9]+$/i.test(poEnv('PAYSTACK_PLAN_CODE'));
const poLivePilotEmail = () => poEnv('PAYSTACK_LIVE_PILOT_EMAIL').toLowerCase();
const poPSMode = ref => /^PO-PS-LIVE-[a-f0-9]{32}$/.test(String(ref||''))?'live':/^PO-PS-TEST-[a-f0-9]{32}$/.test(String(ref||''))?'test':null;
const poPSReference = mode => 'PO-PS-'+(mode==='live'?'LIVE':'TEST')+'-'+crypto.randomBytes(16).toString('hex');
const poPSReferenceFilter = mode => mode==='live'?/^PO-PS-LIVE-[a-f0-9]{32}$/:/^PO-PS-TEST-[a-f0-9]{32}$/;
const poPSReceipt = (mode,id) => (mode==='live'?'paystack-live:':'paystack:')+id;
const poVerifiedLearner = user => !!user&&user.role==='learner'&&['learner','practice'].includes(user.accountType)&&user.emailVerified===true;
const poRenewalTestEmail = () => poEnv('PAYSTACK_RENEWAL_TEST_EMAIL').toLowerCase();
const poPublicLive = () => poEnv('PAYSTACK_LIVE_PUBLIC_ENABLED')==='true';
const poReservedTestEmail = email => {
  const value=String(email||'').trim().toLowerCase();
  const reserved=[poTestEmail(),poRenewalTestEmail(),poEnv('PAYFAST_TEST_EMAIL').toLowerCase(),poEnv('PAYMENT_TEST_EMAIL').toLowerCase()].filter(Boolean);
  return !!value&&reserved.includes(value);
};
const poPilotConfigured = () => !!poLivePilotEmail()&&!poReservedTestEmail(poLivePilotEmail());
const poLivePilot = user => poVerifiedLearner(user)&&poPilotConfigured()&&String(user.email).trim().toLowerCase()===poLivePilotEmail();
const poLiveLearner = user => poVerifiedLearner(user)&&!!String(user.email||'').trim()&&(poPublicLive()||poLivePilot(user));
const poRenewalTestEnabled = () => poPaystackConfigured() && poEnv('PAYSTACK_RENEWAL_TEST_ENABLED') === 'true' && !!poRenewalTestEmail() && poRenewalTestEmail() !== poTestEmail() && /^PLN_[a-z0-9]+$/i.test(poEnv('PAYSTACK_RENEWAL_TEST_PLAN_CODE')) && poEnv('PAYSTACK_RENEWAL_TEST_PLAN_CODE') !== poEnv('PAYSTACK_PLAN_CODE');
const poHourlyLearner = user => poRenewalTestEnabled() && !!user && user.role === 'learner' && ['learner','practice'].includes(user.accountType) && user.emailVerified === true && String(user.email).toLowerCase() === poRenewalTestEmail();
const poGatewayLearner = (user, provider, mode='live') => provider==='paystack'&&mode==='live'&&poLiveLearner(user);
// Production checkout is live only. Historical sandbox records still reconcile by reference.
const poCheckoutMode = () => 'live';
const poOzowConfigured = () => poEnv('OZOW_TEST_MODE') === 'true' && poEnv('OZOW_STAGING_CONFIRMED') === 'true' && ['OZOW_API_KEY','OZOW_PRIVATE_KEY','OZOW_SITE_CODE'].every(k => !!poEnv(k));
// Paystack is the only provider for NEW checkouts. Historical provider records are retained.
const poGatewayEnabled = (provider,mode='live') => provider==='paystack' && mode==='live' && !!APP_URL && !!API_URL && poPaystackConfigured('live')
  && poEnv('PAYSTACK_LIVE_ENABLED')==='true' && /^whsec_/.test(poEnv('PAYSTACK_LIVE_WEBHOOK_SECRET')) && (poPublicLive()||poPilotConfigured());
const POExternalSubscription = mongoose.models.POExternalSubscription || mongoose.model('POExternalSubscription',new mongoose.Schema({
  _id:mongoose.Schema.Types.ObjectId, provider:{type:String,enum:['paystack','ozow'],required:true}, reference:{type:String,required:true}, email:String,
  state:{type:String,enum:['pending','active','paid','cancelled'],default:'pending'}, planCode:String, planId:Number, planInterval:String,
  customerId:Number, customerCode:String, authorizationCode:{type:String,select:false}, subscriptionCode:String, nextExpectedAt:Date, startedAt:Date,
  checkoutUrl:{type:String,select:false}
},{timestamps:true}));
const POExternalReceipt = mongoose.models.POExternalReceipt || mongoose.model('POExternalReceipt',new mongoose.Schema({_id:String,userId:mongoose.Schema.Types.ObjectId,reference:String,paymentReference:String},{timestamps:true}));
const poRefOK = ref => typeof ref==='string' && /^[a-zA-Z0-9._-]{1,100}$/.test(ref);
const poHexEqual = (sent,expected) => typeof sent==='string' && /^[a-f0-9]+$/i.test(sent) && sent.length===expected.length && crypto.timingSafeEqual(Buffer.from(sent.toLowerCase()),Buffer.from(expected));
const poProviderLabel = ref => poPSMode(ref)?'Paystack':String(ref||'').startsWith('PO-OZ-TEST-')?'Ozow':String(ref||'').startsWith('PO-TEST-')?'PayFast':'Other';
const poTestReference = ref => /^PO-(?:(?:PS|OZ)-)?TEST-/.test(String(ref||''));
async function poGatewayJson(url, options={}) {
  const r=await fetch(url,{...options,signal:AbortSignal.timeout(15000),redirect:'error'});
  const d=await r.json(); if(!r.ok)throw Error('Provider request rejected'); return d;
}
async function poPS(path, method='GET',body,mode='test') {
  if(!poPaystackConfigured(mode))throw Error('Paystack configuration missing');
  const d=await poGatewayJson('https://api.paystack.co'+path,{method,headers:{Authorization:'Bearer '+poPaystackKey(mode),'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  if(d.status!==true)throw Error('Paystack request not confirmed'); return d.data;
}
async function poPSPlan(user,mode='test') {
  const hourly=mode==='test'&&poHourlyLearner(user);
  const code=poEnv(mode==='live'?'PAYSTACK_LIVE_PLAN_CODE':hourly?'PAYSTACK_RENEWAL_TEST_PLAN_CODE':'PAYSTACK_PLAN_CODE');
  const p=await poPS('/plan/'+encodeURIComponent(code),'GET',undefined,mode);
  if(p.domain!=null&&p.domain!==mode)throw Error('Plan mode mismatch');
  if(p.plan_code!==code||Number(p.amount)!==9900||p.currency!=='ZAR'||p.interval!==(hourly?'hourly':'monthly')||!Number.isSafeInteger(Number(p.id))||Number(p.invoice_limit||0)!==(hourly?2:0))throw Error('Paystack plan configuration mismatch');
  return p;
}
function poSafeCheckout(url, provider) {
  const u=new URL(url);if(u.protocol!=='https:'||u.username||u.password||u.port)throw Error('Invalid checkout URL');
  if(provider==='paystack' ? u.hostname!=='checkout.paystack.com' : u.hostname!=='stagingpay.ozow.com')throw Error('Unexpected checkout host');return u.href;
}
function poOzHash(values) {return crypto.createHash('sha512').update((values.join('')+poEnv('OZOW_PRIVATE_KEY')).toLowerCase()).digest('hex');}
async function poOzStart(reference) {
  if(!poOzowConfigured())throw Error('Ozow staging credentials not confirmed');
  const back=API_URL+'/api/ozow/return?reference='+encodeURIComponent(reference);
  const d={siteCode:poEnv('OZOW_SITE_CODE'),countryCode:'ZA',currencyCode:'ZAR',amount:'99.00',transactionReference:reference,bankReference:'PO'+reference.slice(-12),cancelUrl:back,errorUrl:back,successUrl:back,notifyUrl:API_URL+'/api/ozow/notify',isTest:true};
  d.hashCheck=poOzHash([d.siteCode,d.countryCode,d.currencyCode,d.amount,d.transactionReference,d.bankReference,d.cancelUrl,d.errorUrl,d.successUrl,d.notifyUrl,String(d.isTest)]);
  const result=await poGatewayJson('https://stagingapi.ozow.com/postpaymentrequest',{method:'POST',headers:{ApiKey:poEnv('OZOW_API_KEY'),'Content-Type':'application/json'},body:JSON.stringify(d)});
  if(result.errorMessage||!result.url)throw Error('Ozow staging checkout rejected');return poSafeCheckout(result.url,'ozow');
}
function poLearnerTest(user){return !!user&&user.role==='learner'&&['learner','practice'].includes(user.accountType)&&user.emailVerified===true&&String(user.email).toLowerCase()===poTestEmail();}
app.get('/api/payment-gateways',authRequired,async(req,res)=>{
  res.set('Cache-Control','no-store');try{const u=await User.findById(req.user.userId);
  const s=await POExternalSubscription.findById(req.user.userId).lean();
  const old=await PORecurring.findById(req.user.userId).lean();
  const active=!!u&&Math.max(Date.parse(u.paidUntil)||0,Date.parse(u.premiumExpiresAt)||0)>Date.now();
  const mode=poCheckoutMode(u);
  const crossMode=mode==='live'
    ? (!!old||(!!s&&poPSMode(s.reference)!=='live')||(!!u?.lastPaymentId&&poPSMode(u.lastPaymentId)!=='live')||!!await Payment.exists({userId:req.user.userId,m_payment_id:{$not:/^PO-PS-LIVE-[a-f0-9]{32}$/}}))
    : (poGatewayLearner(u,'paystack','test')&&(poPSMode(s?.reference)==='live'||poPSMode(u?.lastPaymentId)==='live'||!!await Payment.exists({userId:req.user.userId,m_payment_id:/^PO-PS-LIVE-/})));
  const paystack=!crossMode&&poGatewayLearner(u,'paystack',mode)&&poGatewayEnabled('paystack',mode);
  const pendingReference=!active&&s?.provider==='paystack'&&s.state==='pending'&&poPSMode(s.reference)==='live'&&poPaystackConfigured('live')&&String(s.email).toLowerCase()===String(u?.email).toLowerCase()?s.reference:null;
  return res.json({paystack,ozow:false,test:mode==='test',mode,active,pendingReference,blocked:!!(crossMode||s&&['pending','active'].includes(s.state)||old&&old.state!=='cancelled'),...(crossMode?{message:'Your account has earlier billing records that require review. Please contact support before subscribing.'}:{})});}catch{res.status(500).json({message:'Could not check payment options.'});}
});
app.post('/api/payment-gateways/initiate',authRequired,async(req,res)=>{
  const provider=req.body?.provider;if(provider!=='paystack')return res.status(503).json({message:'This payment method is not available.'});
  if(req.body?.consent!==true)return res.status(400).json({message:'Confirm payment first.'});
  let session;try{
    const user=await User.findById(req.user.userId);const mode=poCheckoutMode(user);
    if(!poGatewayLearner(user,provider,mode)||!poGatewayEnabled(provider,mode))return res.status(403).json({message:'Checkout is not enabled for this verified learner.'});
    // Explicit live consent prevents a cached sandbox UI from starting a real payment.
    if(mode==='live'&&req.body?.paymentMode!=='live')return res.status(409).json({message:'Please refresh Pricing and confirm your monthly subscription.'});
    if(mode==='test'&&req.body?.paymentMode==='live')return res.status(409).json({message:'Payment mode changed. Refresh Pricing.'});
    const plan=await poPSPlan(user,mode);
    const reference=poPSReference(mode);
    session=await mongoose.startSession();await session.withTransaction(async()=>{
      const u=await User.findById(user._id).session(session);if(!poGatewayLearner(u,provider,mode)||poCheckoutMode(u)!==mode||!poGatewayEnabled(provider,mode)||(mode==='test'&&(plan.interval==='hourly')!==poHourlyLearner(u)))throw Error('Account changed');
      if(Math.max(Date.parse(u.paidUntil)||0,Date.parse(u.premiumExpiresAt)||0)>Date.now())throw Error('ACTIVE_ACCESS');
      const legacy=await PORecurring.findById(u._id).session(session);if(legacy&&legacy.state!=='cancelled')throw Error('CHECKOUT_EXISTS');
      const current=await POExternalSubscription.findById(u._id).session(session);if(current&&['pending','active'].includes(current.state))throw Error('CHECKOUT_EXISTS');
      if(mode==='live'&&(legacy||current&&poPSMode(current.reference)!=='live'||(!!u.lastPaymentId&&poPSMode(u.lastPaymentId)!=='live')||await Payment.exists({userId:u._id,m_payment_id:{$not:/^PO-PS-LIVE-[a-f0-9]{32}$/}}).session(session)))throw Error('CROSS_MODE');
      if(mode==='test'&&(current&&poPSMode(current.reference)==='live'||poPSMode(u.lastPaymentId)==='live'||await Payment.exists({userId:u._id,m_payment_id:/^PO-PS-LIVE-/}).session(session)))throw Error('CROSS_MODE');
      await User.updateOne({_id:u._id},{$inc:{__v:1}},{session});
      if(current)await POExternalSubscription.deleteOne({_id:u._id},{session});
      await POExternalSubscription.create([{_id:u._id,provider,reference,email:u.email,planCode:plan?.plan_code,planId:plan?.id,planInterval:plan?.interval}],{session});
      await Payment.create([{userId:u._id,m_payment_id:reference,plan:'monthly',amount:PO_PRICE,status:'PENDING'}],{session});
    });
    let url;if(provider==='paystack'){
      const d=await poPS('/transaction/initialize','POST',{email:user.email,amount:9900,currency:'ZAR',reference,plan:plan.plan_code,channels:['card'],callback_url:APP_URL+'/pricing.html?payment=returned&id='+encodeURIComponent(reference)},mode);
      if(d.reference!==reference)throw Error('Reference mismatch');url=poSafeCheckout(d.authorization_url,provider);
    }else url=await poOzStart(reference);
    await POExternalSubscription.updateOne({_id:user._id,reference},{$set:{checkoutUrl:url}});return res.json({url,reference});
  }catch(e){if(e.message==='CROSS_MODE')return res.status(409).json({message:'This account has incompatible historical billing records. Contact support before making a payment.'});if(['ACTIVE_ACCESS','CHECKOUT_EXISTS'].includes(e.message)||e.code===11000)return res.status(409).json({message:'An active plan or unresolved checkout already exists. Open My Subscription or contact support.'});console.warn('Gateway checkout not confirmed:',provider);return res.status(502).json({message:'Checkout could not be confirmed. Contact support before trying again; do not make a duplicate payment.'});}finally{if(session)await session.endSession();}
});
async function poPSVerify(reference,mode='test'){if(!poRefOK(reference))throw Error('Invalid transaction reference');const t=await poPS('/transaction/verify/'+encodeURIComponent(reference),'GET',undefined,mode);if(t.reference!==reference||t.domain!==mode||t.status!=='success'||Number(t.amount)!==9900||t.currency!=='ZAR'||t.channel!=='card'||!t.id||!Number.isFinite(Date.parse(t.paid_at)))throw Error('Transaction is not a verified R99 card payment');return t;}
function poPSMatch(sub,t){return Number(sub.customerId)===Number(t.customer?.id)&&sub.customerCode===t.customer?.customer_code&&sub.authorizationCode===t.authorization?.authorization_code&&String(t.customer?.email||'').toLowerCase()===String(sub.email).toLowerCase();}
async function poPSFindInitial(sub,t){
  if(String(t.customer?.email||'').toLowerCase()!==String(sub.email).toLowerCase()||!t.customer?.id||!t.customer?.customer_code||!t.authorization?.authorization_code)throw Error('Customer mismatch');
  const mode=poPSMode(sub.reference);if(!mode||t.domain!==mode)throw Error('Payment mode mismatch');
  const list=await poPS('/subscription?customer='+encodeURIComponent(t.customer.id)+'&plan='+encodeURIComponent(sub.planId)+'&perPage=100','GET',undefined,mode);
  if(!Array.isArray(list)||list.length>=100)throw Error('Subscription list ambiguous');
  const matches=list.filter(x=>x.domain===mode&&x.plan?.plan_code===sub.planCode&&Number(x.amount)===9900&&x.authorization?.authorization_code===t.authorization.authorization_code&&Number(x.customer?.id)===Number(t.customer.id)&&x.status==='active'&&Date.parse(x.createdAt||x.created_at)>=new Date(sub.createdAt).getTime()-60000);
  if(matches.length!==1)throw Error('Waiting for unique Paystack subscription');
  const x=matches[0];if(!/^SUB_[a-z0-9]+$/i.test(x.subscription_code||'')||!Number.isFinite(Date.parse(x.next_payment_date)))throw Error('Subscription details unavailable');return x;
}
async function poCreditExternal({sub,ref,receipt,paidAt,ps,initial}){
  const session=await mongoose.startSession();
  let outcome;
  try{await session.withTransaction(async()=>{
    outcome=undefined;
    if(await POExternalReceipt.findById(receipt).session(session)){outcome='duplicate_ignored';return;}
    const current=await POExternalSubscription.findById(sub._id).select('+authorizationCode').session(session);if(!current||current.reference!==sub.reference||current.provider!==sub.provider)throw Error('Checkout no longer matches');
    const user=await User.findById(sub._id).session(session);if(!user||String(user.email).toLowerCase()!==String(current.email).toLowerCase())throw Error('Account unavailable');
    const mode=poPSMode(current.reference);
    if(current.provider==='paystack'&&(!mode||ps?.domain!==mode))throw Error('Payment mode mismatch');
    if(mode==='live'&&(current.planInterval!=='monthly'||!!user.lastPaymentId&&poPSMode(user.lastPaymentId)!=='live'))throw Error('Live entitlement mismatch');
    if(mode!=='live'&&poPSMode(user.lastPaymentId)==='live')throw Error('Sandbox cannot extend live entitlement');
    let payment=await Payment.findOne({m_payment_id:current.reference,userId:user._id}).session(session);if(!payment||Number(payment.amount)!==PO_PRICE)throw Error('Unknown payment');
    if(initial&&payment.status==='COMPLETE'){outcome='duplicate_ignored';return;}
    if(!initial){if(payment.status!=='COMPLETE'||!current.subscriptionCode||current.subscriptionCode!==sub.subscriptionCode)throw Error('Renewal not linked');payment=(await Payment.create([{userId:user._id,m_payment_id:poPSReference(poPSMode(current.reference)),plan:'monthly',amount:PO_PRICE,status:'PENDING'}],{session}))[0];}
    await POExternalReceipt.create([{_id:receipt,userId:user._id,reference:ref,paymentReference:payment.m_payment_id}],{session});
    const base=Math.max(Date.parse(paidAt),Date.parse(user.paidUntil)||0,Date.parse(user.premiumExpiresAt)||0);if(!Number.isFinite(base))throw Error('Invalid payment date');
    let until=addOneSouthAfricanCalendarMonth(base);
    if(ps){const next=Date.parse(ps.next_payment_date);if(current.planInterval==='hourly'){until=new Date(Number.isFinite(next)&&next>base&&next<=base+3600000?next:base+3600000);}else if(Number.isFinite(next)&&next>Date.parse(paidAt)&&next>base)until=new Date(next);else {const day=Math.min(Number(poLocalDate(paidAt).slice(-2)),28);until=poAnchorMonth(base,day);}if(until.getTime()<=base)throw Error('Invalid next billing date');
      if(initial){current.startedAt=new Date(paidAt);current.customerId=sub.customerId;current.customerCode=sub.customerCode;current.authorizationCode=sub.authorizationCode;current.subscriptionCode=ps.subscription_code;current.state='active';}current.nextExpectedAt=current.state==='cancelled'||['complete','completed','cancelled','non-renewing'].includes(ps.status)?null:until;
    }else {current.state='paid';if(initial)current.startedAt=new Date(paidAt);}
    await current.save({session});payment.status='COMPLETE';payment.payment_status_raw='COMPLETE';payment.amount_gross=PO_PRICE;await payment.save({session});
    user.paidUntil=until;user.subscriptionStatus='active';user.lastPaymentId=payment.m_payment_id;user.premium=true;user.premiumActivatedAt=new Date(paidAt);user.premiumExpiresAt=until;user.trialActive=false;await user.save({session});
    const provider=current.provider==='paystack'?'Paystack':'Ozow';const isTest=mode!=='live';
    const renewalDetails=current.provider==='paystack'?(current.nextExpectedAt?'Next scheduled payment: '+formatEmailDate(current.nextExpectedAt)+' (South Africa).':'No automatic renewal date is currently scheduled.'):'Renew manually when your access ends.';
    const body=`${isTest?'A sandbox transaction was verified. No funds were collected.':initial?'Thank you for subscribing to Practice Online Premium. Your payment has been confirmed and your Premium access is active.':'Thank you for continuing your Practice Online Premium subscription. Your renewal payment has been confirmed.'}\n\nPlan: Practice Online Premium\nPayment provider: ${provider}\nAmount: R99.00\nPayment reference: ${payment.m_payment_id}\nPayment date: ${formatEmailDate(paidAt)} (South Africa)\nPremium access ends: ${formatEmailDate(until)} (South Africa)\n${isTest?'Sandbox billing only.':renewalDetails}\n\nYou can manage your subscription and view your payment history in your Practice Online account.\n\nThis payment confirmation is not a tax invoice.`;
    const notices=[{recipient:user.email,subject:isTest?'Practice Online | Sandbox transaction confirmed':initial?'Practice Online | Premium subscription confirmed':'Practice Online | Premium subscription renewed',body:`Dear ${user.firstName||'Learner'},\n\n${body}\n\nKind regards,\nPractice Online Team`}];if(SUPPORT_NOTIFICATION_EMAIL&&SUPPORT_NOTIFICATION_EMAIL.toLowerCase()!==String(user.email).toLowerCase())notices.push({recipient:SUPPORT_NOTIFICATION_EMAIL,subject:isTest?'Practice Online | Sandbox transaction verified':'Practice Online | Payment confirmed',body:'Learner: '+user.email+'\n\n'+body});await PaymentConfirmationNotice.insertMany(notices,{session,ordered:true});
    outcome='payment_processed';
  });return outcome;}finally{await session.endSession();}
}
async function poPSInitial(reference,mode=poPSMode(reference)){
  if(!mode||mode!==poPSMode(reference))return 'mode_mismatch';
  const sub=await POExternalSubscription.findOne({reference,provider:'paystack'}).select('+authorizationCode');
  if(!sub)return 'unmatched_payment';
  const payment=await Payment.findOne({m_payment_id:reference,userId:sub._id}).lean();
  if(payment?.status==='COMPLETE')return 'duplicate_ignored';
  const t=await poPSVerify(reference,mode);
  const ps=await poPSFindInitial(sub,t);
  sub.customerId=t.customer.id;sub.customerCode=t.customer.customer_code;sub.authorizationCode=t.authorization.authorization_code;
  return poCreditExternal({sub,ref:reference,receipt:poPSReceipt(mode,t.id),paidAt:t.paid_at,ps,initial:true});
}
async function poPSFailedRenewal(d,mode='test') {
  const invoiceCode=d.invoice_code;
  const subscriptionCode=d.subscription?.subscription_code;
  if(d.domain!==mode||d.paid!==false||d.status==='success'||d.transaction?.status==='success'||
    Number(d.amount)!==9900||typeof invoiceCode!=='string'||!/^INV_[a-z0-9]{1,80}$/i.test(invoiceCode)||
    typeof subscriptionCode!=='string'||!/^SUB_[a-z0-9]{1,80}$/i.test(subscriptionCode)||
    (d.transaction?.currency!=null&&d.transaction.currency!=='ZAR'))return 'failure_event_ignored';
  const receipt=(mode==='live'?'paystack-live-failed:':'paystack-failed:')+subscriptionCode+':'+invoiceCode;
  const session=await mongoose.startSession();
  let outcome;
  try {
    await session.withTransaction(async()=>{
      outcome=undefined;
      if(await POExternalReceipt.findById(receipt).session(session)){outcome='duplicate_ignored';return;}
      const sub=await POExternalSubscription.findOne({provider:'paystack',reference:poPSReferenceFilter(mode),subscriptionCode,state:'active'}).session(session);
      if(!sub){outcome='unmatched_failure';return;}
      if(!sub.customerId||!sub.customerCode||Number(d.customer?.id)!==Number(sub.customerId)||
        d.customer?.customer_code!==sub.customerCode||String(d.customer?.email||'').toLowerCase()!==String(sub.email||'').toLowerCase()){
        outcome='failure_customer_mismatch';return;
      }
      const user=await User.findById(sub._id).session(session);
      if(!(mode==='live'?poVerifiedLearner(user):(poLearnerTest(user)||poHourlyLearner(user)))||String(user.email).toLowerCase()!==String(sub.email).toLowerCase()){
        outcome='failure_account_ineligible';return;
      }
      const original=await Payment.findOne({userId:user._id,m_payment_id:sub.reference,status:'COMPLETE'}).session(session);
      if(!original||Number(original.amount)!==PO_PRICE){outcome='unmatched_failure';return;}
      const end=Math.max(user.subscriptionStatus==='active'?Date.parse(user.paidUntil)||0:0,user.premium===true?Date.parse(user.premiumExpiresAt)||0:0);
      const access=end>Date.now()
        ? 'Your current Premium access remains available until '+formatEmailDate(new Date(end))+' (South Africa).'
        : 'Your previous paid access has ended. Please check My Subscription for your current access.';
      const body='We were unable to process your automatic R99.00 monthly Premium subscription payment. No successful renewal has been recorded.\n\n'+access+
        '\n\nPlease sign in to Practice Online and check My Subscription before making another payment. Contact our support team if you need help.'+(mode==='test'?'\n\nThis notification relates to a sandbox subscription. No funds were collected.':'');
      const notices=[{recipient:user.email,subject:mode==='test'?'Practice Online | Sandbox subscription payment unsuccessful':'Practice Online | Subscription payment unsuccessful',body:'Dear '+(user.firstName||'Learner')+',\n\n'+body+'\n\nKind regards,\nPractice Online Team'}];
      if(SUPPORT_NOTIFICATION_EMAIL&&SUPPORT_NOTIFICATION_EMAIL.toLowerCase()!==String(user.email).toLowerCase()){
        notices.push({recipient:SUPPORT_NOTIFICATION_EMAIL,subject:mode==='test'?'Practice Online | Sandbox subscription renewal unsuccessful':'Practice Online | Subscription renewal unsuccessful',body:'Learner: '+user.email+'\nInvoice: '+invoiceCode+'\n\n'+body});
      }
      await POExternalReceipt.create([{_id:receipt,userId:user._id,reference:invoiceCode}],{session});
      await PaymentConfirmationNotice.insertMany(notices,{session,ordered:true});
      outcome='failed_renewal_notice_queued';
    });
    return outcome;
  }catch(error){
    if(error?.code===11000&&await POExternalReceipt.exists({_id:receipt}))return 'duplicate_ignored';
    throw error;
  }finally{await session.endSession();}
}

// Refunds are initiated ONLY by an administrator in the Paystack Dashboard.
// This integration reads Paystack's refund state; it never creates a refund.
const PORefundState=mongoose.models.PORefundState||mongoose.model('PORefundState',new mongoose.Schema({
  _id:String,userId:{type:mongoose.Schema.Types.ObjectId,index:true,required:true},mode:String,transactionId:String,
  refunds:[{_id:false,id:String,amountMinor:Number,status:String}],processedMinor:{type:Number,default:0},pendingMinor:{type:Number,default:0},
  failed:{type:Boolean,default:false},needsAttention:{type:Boolean,default:false},accessRevoked:{type:Boolean,default:false},reviewRequired:{type:Boolean,default:false}
},{timestamps:true}));
const poRefundEvents=['refund.pending','refund.processing','refund.needs-attention','refund.failed','refund.processed'];
const poRefundStatuses=['pending','processing','needs-attention','failed','processed'];
const poRefundId=v=>(typeof v==='string'||typeof v==='number'&&Number.isSafeInteger(v))&&/^\d{1,20}$/.test(String(v))?String(v):null;
function poNormalizeRefunds(list,transactionId,mode){
  if(!Array.isArray(list)||!list.length||list.length>=100)throw Error('Refund list unavailable or incomplete');
  const ids=new Set();return list.map(r=>{const id=poRefundId(r.id),transaction=poRefundId(r.transaction?.id??r.transaction),amount=Number(r.amount);
    if(!id||ids.has(id)||transaction!==transactionId||r.domain!==mode||r.currency!=='ZAR'||!Number.isSafeInteger(amount)||amount<=0||amount>9900||!poRefundStatuses.includes(r.status))throw Error('Refund record mismatch');
    ids.add(id);return {id,amountMinor:amount,status:r.status};});
}
function poMergeRefunds(prior,fetched){
  const byId=new Map(prior.map(r=>[r.id,{id:r.id,amountMinor:r.amountMinor,status:r.status}]));
  for(const r of fetched){const old=byId.get(r.id);if(old&&old.amountMinor!==r.amountMinor)throw Error('Refund amount changed');if(old?.status==='processed')continue;byId.set(r.id,r);}
  const refunds=[...byId.values()].sort((a,b)=>a.id.localeCompare(b.id));
  const processedMinor=refunds.filter(r=>r.status==='processed').reduce((s,r)=>s+r.amountMinor,0);
  const pendingMinor=refunds.filter(r=>['pending','processing','needs-attention'].includes(r.status)).reduce((s,r)=>s+r.amountMinor,0);
  if(processedMinor>9900||processedMinor+pendingMinor>9900)throw Error('Refund totals exceed original payment');
  return {refunds,processedMinor,pendingMinor,failed:refunds.some(r=>r.status==='failed'),needsAttention:refunds.some(r=>r.status==='needs-attention')};
}
function poRefundView(record){
  if(!record)return null;
  return {status:record.processedMinor===9900?'REFUNDED':record.processedMinor>0?'PARTIALLY_REFUNDED':record.pendingMinor>0?'REFUND_PENDING':record.failed?'REFUND_FAILED':'NONE',
    refundedAmount:record.processedMinor/100,pendingAmount:record.pendingMinor/100,needsAttention:!!record.needsAttention,accessRevoked:!!record.accessRevoked,reviewRequired:!!record.reviewRequired};
}
function poCanRevokeRefundAccess({mode,user,sub,payment,otherPayments,legacy,enabled}){
  return enabled&&mode==='live'&&poVerifiedLearner(user)&&user.lastPaymentId===payment.m_payment_id&&sub?.provider==='paystack'&&sub.state==='cancelled'&&sub.reference===payment.m_payment_id&&poPSMode(sub.reference)==='live'&&!otherPayments&&!legacy;
}
async function poPSRefund(d,mode){
  const ref=d.transaction_reference??d.transaction?.reference;
  if(d.domain!=null&&d.domain!==mode)return 'refund_mode_mismatch';
  if(typeof ref!=='string'||!/^[a-zA-Z0-9._-]{1,100}$/.test(ref))throw Error('Refund transaction reference missing');
  // Do not accept an amount or status from the event itself. Read the authoritative transaction and refunds.
  const t=await poPS('/transaction/verify/'+encodeURIComponent(ref),'GET',undefined,mode);
  const transactionId=poRefundId(t.id);
  if(!transactionId||t.reference!==ref||t.domain!==mode||Number(t.amount)!==9900||t.currency!=='ZAR'||t.channel!=='card')return 'refund_unmatched_transaction';
  const receipt=await POExternalReceipt.findById(poPSReceipt(mode,transactionId)).lean();
  if(!receipt){if(poPSMode(ref)===mode)throw Error('Verified payment receipt not yet recorded');return 'refund_unmatched_receipt';}
  if(receipt.reference!==ref)throw Error('Refund receipt reference mismatch');
  const paymentReference=receipt.paymentReference||(poPSMode(ref)===mode?ref:null);
  if(!paymentReference||poPSMode(paymentReference)!==mode){console.warn('[PaystackRefund] historical renewal mapping requires manual review',{mode,transactionId});throw Error('Historical refund mapping unavailable');}
  const fetched=poNormalizeRefunds(await poPS('/refund?transaction='+encodeURIComponent(transactionId)+'&currency=ZAR&perPage=100&page=1','GET',undefined,mode),transactionId,mode);
  const session=await mongoose.startSession();let outcome;
  try{await session.withTransaction(async()=>{
    const payment=await Payment.findOne({m_payment_id:paymentReference,userId:receipt.userId,status:'COMPLETE'}).session(session);
    if(!payment||Number(payment.amount)!==99)throw Error('Original payment not found');
    const user=await User.findById(payment.userId).session(session);
    const previous=await PORefundState.findById(paymentReference).session(session);
    if(previous&&(previous.mode!==mode||previous.transactionId!==transactionId||String(previous.userId)!==String(payment.userId)))throw Error('Refund identity mismatch');
    const next=poMergeRefunds(previous?.refunds||[],fetched);
    let accessRevoked=!!previous?.accessRevoked,reviewRequired=false;
    if(next.processedMinor===9900&&mode==='live'&&user?.lastPaymentId===paymentReference&&!accessRevoked){
      const current=await POExternalSubscription.findById(user._id).session(session);
      const legacy=await PORecurring.exists({_id:user._id}).session(session);
      const otherPayments=await Payment.exists({userId:user._id,status:'COMPLETE',m_payment_id:{$ne:paymentReference}}).session(session);
      const currentEnd=Math.max(Date.parse(user.paidUntil)||0,Date.parse(user.premiumExpiresAt)||0);
      if(currentEnd>Date.now()){
        if(poCanRevokeRefundAccess({mode,user,sub:current,payment,otherPayments,legacy,enabled:poEnv('PAYSTACK_REFUND_REVOKE_FULL')==='true'})){
          const now=new Date();user.paidUntil=now;user.premiumExpiresAt=now;user.premium=false;user.subscriptionStatus='none';user.trialActive=false;await user.save({session});accessRevoked=true;
        }else reviewRequired=true;
      }
    }
    if(next.needsAttention)reviewRequired=true;
    if(previous&&JSON.stringify(previous.refunds.map(r=>({id:r.id,amountMinor:r.amountMinor,status:r.status})))===JSON.stringify(next.refunds)&&accessRevoked===previous.accessRevoked&&reviewRequired===previous.reviewRequired){outcome='duplicate_ignored';return;}
    const record={...next,mode,userId:payment.userId,transactionId,accessRevoked,reviewRequired};
    await PORefundState.updateOne({_id:paymentReference},{$set:record},{upsert:true,session});
    const notices=[];const test=mode==='test'?'Sandbox ':'';
    if(user?.email&&(next.processedMinor>(previous?.processedMinor||0)||accessRevoked&&!previous?.accessRevoked)){
      const total=(next.processedMinor/100).toFixed(2);const access=accessRevoked?'Premium access for this fully refunded payment has ended.':reviewRequired?'Your access is under review. Contact support if you have questions.':'No access change has been made by this refund notification.';
      const body=`Your refund has been processed by Paystack.\n\nOriginal payment reference: ${paymentReference}\nTotal refunded: R${total}\n${access}\n${mode==='test'?'Sandbox only. No real money refunded.\n':''}Please allow time for your bank to reflect the refund. If you have questions, contact our support team. This confirmation is not a tax invoice.`;
      notices.push({recipient:user.email,subject:`Practice Online | ${test}Refund processed`,body:`Dear ${user.firstName||'Learner'},\n\n${body}\n\nKind regards,\nPractice Online Team`});
    }
    if(SUPPORT_NOTIFICATION_EMAIL&&(reviewRequired||next.processedMinor>(previous?.processedMinor||0)||next.failed&&!previous?.failed))notices.push({recipient:SUPPORT_NOTIFICATION_EMAIL,subject:`Practice Online | ${test}Refund update${reviewRequired?' (review required)':''}`,body:`Payment: ${paymentReference}\nTransaction ID: ${transactionId}\nProcessed: R${(next.processedMinor/100).toFixed(2)}\nPending: R${(next.pendingMinor/100).toFixed(2)}\nAccess revoked: ${accessRevoked?'Yes':'No'}\nReview required: ${reviewRequired?'Yes':'No'}`});
    if(notices.length)await PaymentConfirmationNotice.insertMany(notices,{session,ordered:true});
    outcome=reviewRequired?'refund_review_required':accessRevoked?'refund_access_revoked':'refund_synchronized';
  });return outcome;}finally{await session.endSession();}
}

function poVerifyWebhookSignature(req,mode) {
  const raw=req.poPaystackRaw;if(!Buffer.isBuffer(raw))return false;
  const signingSecret=poEnv(mode==='live'?'PAYSTACK_LIVE_WEBHOOK_SECRET':'PAYSTACK_TEST_WEBHOOK_SECRET');
  if(signingSecret){
    if(!signingSecret.startsWith('whsec_'))return false;
    const header=req.get('Paystack-Signature')||'';
    const parts=header.split(',').map(v=>v.trim());
    const stamps=parts.filter(v=>v.startsWith('t='));
    if(stamps.length!==1||!/^t=[0-9]{1,12}$/.test(stamps[0]))return false;
    const timestamp=Number(stamps[0].slice(2));if(Math.abs(Math.floor(Date.now()/1000)-timestamp)>300)return false;
    const expected=crypto.createHmac('sha512',signingSecret).update(String(timestamp)+'.').update(raw).digest('hex');
    return parts.filter(v=>v.startsWith('v1=')).some(v=>{const m=/^v1=[^:]+:([0-9a-f]{128})$/i.exec(v);return !!m&&poHexEqual(m[1],expected);});
  }
  const expected=crypto.createHmac('sha512',poPaystackKey(mode)).update(raw).digest('hex');
  return poHexEqual(req.get('x-paystack-signature'),expected);
}
const poPaystackWebhook = mode => async(req,res)=>{
  if(!poPaystackConfigured(mode)||(mode==='live'&&!/^whsec_/.test(poEnv('PAYSTACK_LIVE_WEBHOOK_SECRET'))))return res.sendStatus(503);
  if(!poVerifyWebhookSignature(req,mode))return res.sendStatus(401);
  const d=req.body?.data||{},event=req.body?.event;
  const eventName=[...poRefundEvents,'charge.success','subscription.create','invoice.update','subscription.not_renew','subscription.disable','invoice.create','invoice.payment_failed','subscription.expiring_cards'].includes(event)?event:'other';
  const rawTransactionId=event==='charge.success'?d.id:event==='invoice.update'?d.transaction?.id:null;
  const transactionId=/^[0-9]{1,20}$/.test(String(rawTransactionId??''))?String(rawTransactionId):null;
  const logContext={mode,event:eventName,transactionId};
  let outcome='acknowledged';
  console.info('[PaystackWebhook] received',logContext);
  try{
    if(d.domain!=null&&d.domain!==mode)return res.sendStatus(400);
    if(event==='charge.success'&&poPSMode(d.reference)===mode)outcome=await poPSInitial(d.reference,mode);
    if(event==='subscription.create'){
      const pending=await POExternalSubscription.find({provider:'paystack',reference:poPSReferenceFilter(mode),state:'pending',email:String(d.customer?.email||''),planCode:d.plan?.plan_code||''}).select('reference').limit(2);
      if(pending.length===1)outcome=await poPSInitial(pending[0].reference,mode);
    }
    if(event==='invoice.payment_failed')outcome=await poPSFailedRenewal(d,mode);
    if(poRefundEvents.includes(event))outcome=await poPSRefund(d,mode);
    if(event==='invoice.update'&&d.paid===true&&d.status==='success'){
      const sub=await POExternalSubscription.findOne({provider:'paystack',reference:poPSReferenceFilter(mode),subscriptionCode:d.subscription?.subscription_code||''}).select('+authorizationCode');
      if(sub){const t=await poPSVerify(d.transaction?.reference,mode);if(!poPSMatch(sub,t))throw Error('Renewal customer mismatch');const ps=await poPS('/subscription/'+encodeURIComponent(sub.subscriptionCode),'GET',undefined,mode);if(ps.domain!==mode||ps.subscription_code!==sub.subscriptionCode||ps.plan?.plan_code!==sub.planCode||Number(ps.amount)!==9900)throw Error('Renewal subscription mismatch');outcome=await poCreditExternal({sub,ref:t.reference,receipt:poPSReceipt(mode,t.id),paidAt:t.paid_at,ps,initial:false});}
    }
    if(['subscription.not_renew','subscription.disable'].includes(event)){
      const sub=await POExternalSubscription.findOne({provider:'paystack',reference:poPSReferenceFilter(mode),subscriptionCode:d.subscription_code||''});if(sub){const ps=await poPS('/subscription/'+encodeURIComponent(sub.subscriptionCode),'GET',undefined,mode);if(ps.domain===mode&&ps.subscription_code===sub.subscriptionCode&&ps.plan?.plan_code===sub.planCode&&Number(ps.customer?.id)===sub.customerId&&['non-renewing','cancelled','complete','completed'].includes(ps.status))await poRecordCancellation(POExternalSubscription,sub,'Paystack');}
    }
    console.info('[PaystackWebhook] '+outcome,{...logContext,httpStatus:200});
    return res.sendStatus(200);
  }catch{console.warn('[PaystackWebhook] awaiting_reconciliation',{...logContext,httpStatus:503});return res.sendStatus(503);}
};
app.post('/api/paystack/webhook',poPaystackWebhook('test'));
app.post('/api/paystack/live-webhook',poPaystackWebhook('live'));
app.post('/api/ozow/notify',async(req,res)=>{
  if(!poOzowConfigured())return res.sendStatus(503);
  const d=req.body||{},fields=['SiteCode','TransactionId','TransactionReference','Amount','Status','Optional1','Optional2','Optional3','Optional4','Optional5','CurrencyCode','IsTest','StatusMessage'];
  if(fields.some(k=>d[k]!=null&&typeof d[k]!=='string')||!poHexEqual(d.Hash,poOzHash(fields.map(k=>d[k]||'')))||d.SiteCode!==poEnv('OZOW_SITE_CODE')||d.CurrencyCode!=='ZAR'||String(d.IsTest).toLowerCase()!=='true'||d.Amount!=='99.00'||!/^PO-OZ-TEST-[a-f0-9]{32}$/.test(d.TransactionReference||''))return res.sendStatus(400);
  if(d.Status!=='Complete')return res.sendStatus(200);
  try{
    const sub=await POExternalSubscription.findOne({reference:d.TransactionReference,provider:'ozow'});if(!sub)return res.sendStatus(404);
    const query=new URLSearchParams({siteCode:d.SiteCode,transactionReference:d.TransactionReference,isTest:'true'});
    const rows=await poGatewayJson('https://stagingapi.ozow.com/GetTransactionByReference?'+query,{headers:{ApiKey:poEnv('OZOW_API_KEY')}});
    if(!Array.isArray(rows))throw Error('Invalid verification response');const matches=rows.filter(x=>x.id===d.TransactionId&&x.siteCode===d.SiteCode&&x.transactionReference===d.TransactionReference&&x.status==='Complete'&&Number(x.amount)===99);
    if(matches.length!==1||!Number.isFinite(Date.parse(matches[0].paymentDateUtc)))throw Error('Ozow verification not confirmed');await poCreditExternal({sub,ref:d.TransactionReference,receipt:'ozow:'+d.TransactionId,paidAt:matches[0].paymentDateUtc,initial:true});return res.sendStatus(200);
  }catch{console.warn('Ozow test notification awaiting reconciliation');return res.sendStatus(503);}
});
app.all('/api/ozow/return',(req,res)=>{const ref=req.query.reference;if(!/^PO-OZ-TEST-[a-f0-9]{32}$/.test(typeof ref==='string'?ref:''))return res.sendStatus(400);return res.redirect(303,APP_URL+'/pricing.html?payment=returned&id='+encodeURIComponent(ref));});
app.get('/api/payment-gateways/status/:id',authRequired,async(req,res)=>{
  res.set('Cache-Control','no-store');try{const p=await Payment.findOne({m_payment_id:req.params.id,userId:req.user.userId}).lean();if(!p||!(/^(?:PO-PS-(?:TEST|LIVE)-|PO-OZ-TEST-)/.test(p.m_payment_id)))return res.sendStatus(404);return res.json({status:p.status});}catch{return res.sendStatus(500);}
});
// Recover an existing payment without initiating another charge.
app.post('/api/payment-gateways/reconcile/:id',authRequired,async(req,res)=>{
  res.set('Cache-Control','no-store');
  const ref=req.params.id;
  const mode=poPSMode(ref);if(!mode)return res.sendStatus(400);
  try{
    const user=await User.findById(req.user.userId);
    if(!poVerifiedLearner(user)||!poPaystackConfigured(mode))return res.status(403).json({message:'Verified learner required.'});
    if(mode==='test'&&poPSMode(user.lastPaymentId)==='live')return res.status(409).json({message:'Sandbox payments cannot be applied to live access.'});
    const payment=await Payment.findOne({m_payment_id:ref,userId:user._id}).lean();
    if(!payment)return res.sendStatus(404);
    if(payment.status==='COMPLETE')return res.json({status:'COMPLETE'});
    const sub=await POExternalSubscription.findOne({_id:user._id,reference:ref,provider:'paystack',state:'pending'}).select('+checkoutUrl').lean();
    if(!sub||payment.status!=='PENDING'||Number(payment.amount)!==9900/100||String(sub.email).toLowerCase()!==String(user.email).toLowerCase())return res.status(409).json({message:'This payment requires support review.'});
    const transaction=await poPS('/transaction/verify/'+encodeURIComponent(ref),'GET',undefined,mode);
    if(transaction.reference!==ref||transaction.domain!==mode||Number(transaction.amount)!==9900||transaction.currency!=='ZAR'||String(transaction.customer?.email||'').toLowerCase()!==String(user.email).toLowerCase())return res.status(409).json({message:'The existing checkout could not be matched to your account. Contact support.'});
    if(transaction.status!=='success'){
      // A failed/abandoned checkout may be resumed ONLY via the same stored Paystack URL.
      // Never create a replacement reference while an old checkout can still settle.
      const resumable=['failed','abandoned'].includes(transaction.status);
      const currentPayment=await Payment.findOne({m_payment_id:ref,userId:user._id}).lean();
      if(currentPayment?.status==='COMPLETE')return res.json({status:'COMPLETE'});
      const currentSub=await POExternalSubscription.findOne({_id:user._id,reference:ref,provider:'paystack',state:'pending'}).select('+checkoutUrl').lean();
      if(!currentSub||currentPayment?.status!=='PENDING')return res.status(409).json({message:'Your payment status changed. Refresh My Subscription before paying again.'});
      let resumeUrl=null;
      if(resumable&&currentSub.checkoutUrl&&poCheckoutMode(user)===mode&&poGatewayLearner(user,'paystack',mode)&&poGatewayEnabled('paystack',mode)){
        try{resumeUrl=poSafeCheckout(currentSub.checkoutUrl,'paystack');}catch{}
      }
      const message=resumable
        ? (resumeUrl?'The previous checkout was unsuccessful or unfinished. You can try the same checkout again.':'The previous checkout was unsuccessful or unfinished. Contact support before making a new payment.')
        : 'Your payment has not been confirmed. Please wait or contact support before paying again.';
      return res.json({status:'PENDING',providerStatus:transaction.status,resumeUrl,message});
    }
    await poPSInitial(ref,mode);
    const confirmed=await Payment.findOne({m_payment_id:ref,userId:user._id}).lean();
    return res.json({status:confirmed?.status||'PENDING'});
  }catch(e){
    // Do not log provider payloads, keys or payment authorization details.
    const known=['Transaction is not a verified R99 card payment','Customer mismatch','Subscription list ambiguous','Waiting for unique Paystack subscription','Subscription details unavailable','Provider request rejected','Paystack request not confirmed','Checkout no longer matches','Account unavailable','Unknown payment','Invalid payment date','Invalid next billing date'];
    console.warn('[PaystackRecovery]',known.includes(e.message)?e.message:'Verification or database operation failed');
    return res.status(503).json({message:'Payment not yet verified. Do not pay again. Please retry verification or contact support.'});
  }
});
// Record a provider-confirmed cancellation and queue notifications atomically.
async function poRecordCancellation(Model, sub, provider) {
  const session=await mongoose.startSession();
  try { await session.withTransaction(async()=>{
    const filter={_id:sub._id,state:{$ne:'cancelled'},...(provider==='Paystack'?{provider:'paystack',subscriptionCode:sub.subscriptionCode}:{token:sub.token})};
    const updated=await Model.updateOne(filter,{$set:{state:'cancelled',nextExpectedAt:null}},{session});
    if(!updated.modifiedCount)return;
    const user=await User.findById(sub._id).session(session);
    if(!user?.email)return;
    const end=Math.max(Date.parse(user.paidUntil)||0,Date.parse(user.premiumExpiresAt)||0);
    const access=end>Date.now()?`Your Premium access remains available until ${formatEmailDate(new Date(end))} (South Africa).`:'Your paid access has ended.';
    const isTest=poPSMode(sub.reference)!=='live';const body=`We confirm that automatic renewal of your Premium subscription has been cancelled through ${provider}. No further automatic payments are scheduled.\n\n${access}\n\nYou can view your subscription details in your Practice Online account.${isTest?'\nThis was a sandbox subscription. No funds were collected.':''}`;
    const notices=[{recipient:user.email,subject:isTest?'Practice Online | Sandbox subscription cancellation confirmed':'Practice Online | Subscription cancellation confirmed',body:`Dear ${user.firstName||'Learner'},\n\n${body}\n\nKind regards,\nPractice Online Team`}];
    if(SUPPORT_NOTIFICATION_EMAIL&&SUPPORT_NOTIFICATION_EMAIL.toLowerCase()!==String(user.email).toLowerCase())notices.push({recipient:SUPPORT_NOTIFICATION_EMAIL,subject:isTest?'Practice Online | Sandbox subscription cancelled':'Practice Online | Subscription cancelled',body:`Learner: ${user.email}\n${body}`});
    await PaymentConfirmationNotice.insertMany(notices,{session,ordered:true});
  }); } finally {await session.endSession();}
}
async function poCancelExternal(userId){
  const sub=await POExternalSubscription.findById(userId);if(!sub)return null;
  if(sub.provider==='ozow'){if(sub.state==='pending')throw Error('Bank payment still pending');return 'Bank payments do not renew automatically.';}
  if(sub.state==='cancelled')return 'Automatic renewal is already cancelled.';
  const mode=poPSMode(sub.reference);if(!sub.subscriptionCode||!mode||!poPaystackConfigured(mode))throw Error('Subscription not confirmed');
  let p=await poPS('/subscription/'+encodeURIComponent(sub.subscriptionCode),'GET',undefined,mode);
  if(p.domain!==mode||p.subscription_code!==sub.subscriptionCode||p.plan?.plan_code!==sub.planCode||Number(p.customer?.id)!==sub.customerId)throw Error('Subscription mismatch');
  if(!['non-renewing','cancelled','complete','completed'].includes(p.status)){if(!p.email_token)throw Error('Cancellation token missing');await poPS('/subscription/disable','POST',{code:sub.subscriptionCode,token:p.email_token},mode);p=await poPS('/subscription/'+encodeURIComponent(sub.subscriptionCode),'GET',undefined,mode);}
  if(p.domain!==mode||p.subscription_code!==sub.subscriptionCode||p.plan?.plan_code!==sub.planCode||Number(p.customer?.id)!==sub.customerId||!['non-renewing','cancelled','complete','completed'].includes(p.status))throw Error('Cancellation not confirmed');
  await poRecordCancellation(POExternalSubscription,sub,'Paystack');return 'Automatic renewal cancelled. Your existing paid access remains available until its expiry date.';
}

app.post("/api/subscriptions/cancel-renewal",authRequired,async(req,res)=>{
  try{
    const externalMessage=await poCancelExternal(req.user.userId);if(externalMessage)return res.json({message:externalMessage});
    if(!poSandboxEnabled())return res.status(503).json({message:"Sandbox cancellation unavailable."});
    const user=await User.findById(req.user.userId);
    if(!user||String(user.email).toLowerCase()!==process.env.PAYFAST_TEST_EMAIL.trim().toLowerCase())return res.status(403).json({message:"Test learner only."});
    const sub=await PORecurring.findById(user._id).select("+token");
    if(!sub||!sub.token)return res.status(409).json({message:"No verified recurring subscription to cancel."});
    if(sub.state!=="cancelled"){
      const before=await poSubscriptionApi(sub.token,"fetch","GET");
      if(String(before?.status_text).toUpperCase()!=="CANCELLED")await poSubscriptionApi(sub.token,"cancel","PUT");
      const after=await poSubscriptionApi(sub.token,"fetch","GET");
      if(String(after?.status_text).toUpperCase()!=="CANCELLED")throw Error("Cancellation not confirmed");
      await poRecordCancellation(PORecurring,sub,"PayFast");
    }
    return res.json({message:"Automatic renewal cancelled. Your existing paid access remains available until its expiry date."});
  }catch(e){console.warn('Subscription cancellation not confirmed');return res.status(502).json({message:'Cancellation could not be confirmed. Contact support before retrying.'});}
});
app.post("/api/payfast/initiate", authRequired, (req,res)=>res.status(410).json({message:"PayFast checkout has been retired. Choose Paystack."}));
app.post("/api/payfast/itn", async (req,res) => {
  const reject = (reason, status = 400) => {
    console.warn("PayFast ITN rejected:", reason);
    return res.status(status).send("Verification failed");
  };
  if (!poSandboxEnabled()) return reject("Sandbox configuration", 503);
  const d=req.body;
  if (!d || Object.values(d).some(v=>typeof v!=="string") || !/^PO-TEST-[a-f0-9-]{36}$/.test(d.m_payment_id||"") || d.merchant_id!==PAYFAST_MERCHANT_ID || !/^[a-f0-9]{32}$/.test(d.signature||"")) return reject("Notification fields or merchant mismatch");
  const expected=crypto.createHash("md5").update(payfastItnParameters(d)+"&passphrase="+pfEncode(PAYFAST_PASSPHRASE)).digest("hex");
  if (!crypto.timingSafeEqual(Buffer.from(d.signature),Buffer.from(expected))) return reject("Signature mismatch");
  let session;
  try {
    if (!(await validatePayfastData(d))) return reject("Server confirmation failed");
    if (d.payment_status!=="COMPLETE") return res.status(200).send("OK");
    if (!d.pf_payment_id || Number(d.amount_gross)!==PO_PRICE) return reject("Amount or payment ID mismatch");
    session=await mongoose.startSession();
    await session.withTransaction(async()=>{
      let payment=await Payment.findOne({m_payment_id:d.m_payment_id}).session(session);
      if (!payment || Number(payment.amount)!==PO_PRICE) throw new Error("Unknown payment or amount");
      const sub=await PORecurring.findById(payment.userId).select("+token").session(session);
      const recurring=!!sub && sub.reference===d.m_payment_id;
      if(!recurring && payment.status==="COMPLETE") return;
      if(recurring){
        if(!/^[a-f0-9-]{36}$/i.test(d.token||"") || (sub.token && sub.token!==d.token))throw Error("Subscription token mismatch");
        if(await PORecurringReceipt.findById(d.pf_payment_id).session(session))return;
        await PORecurringReceipt.create([{_id:d.pf_payment_id,userId:payment.userId}],{session});
        if(payment.status==="COMPLETE"){
          const rows=await Payment.create([{userId:payment.userId,m_payment_id:"PO-TEST-"+crypto.randomUUID(),plan:"monthly",amount:PO_PRICE,status:"PENDING"}],{session});
          payment=rows[0];
        }
      }
      const user=await User.findById(payment.userId).session(session);
      if (!user || String(user.email).toLowerCase()!==process.env.PAYFAST_TEST_EMAIL.trim().toLowerCase() || poPSMode(user.lastPaymentId)==='live' || await Payment.exists({userId:user._id,m_payment_id:/^PO-PS-LIVE-/}).session(session)) throw new Error("Unknown or incompatible test learner");
      payment.status="COMPLETE";payment.payment_status_raw="COMPLETE";payment.pf_payment_id=d.pf_payment_id;payment.amount_gross=PO_PRICE;payment.amount_fee=Number(d.amount_fee||0);payment.amount_net=Number(d.amount_net||0);
      await payment.save({session});
      const now=new Date();const base=Math.max(now.getTime(),Date.parse(user.paidUntil)||0,Date.parse(user.premiumExpiresAt)||0);
      const until=recurring?poAnchorMonth(base,sub.billingDay):addOneSouthAfricanCalendarMonth(base);
      if(recurring){sub.token=d.token;if(sub.state!=="cancelled")sub.state="active";sub.nextExpectedAt=until;await sub.save({session});}
      user.paidUntil=until;user.subscriptionStatus="active";user.lastPaymentId=payment.m_payment_id;user.premium=true;user.premiumActivatedAt=now;user.premiumExpiresAt=until;user.trialActive=false;
      await user.save({session});
      // Queue confirmations in the same transaction as the verified payment.
      // A repeated ITN exits on COMPLETE above, without extending access or queuing again.
      const period = `Payment: R${PO_PRICE.toFixed(2)} (sandbox test; no real money charged)\nPlan: Premium — one calendar month\nPayment processed: ${formatEmailDate(now)} (South Africa)\nAccess extended from: ${formatEmailDate(new Date(base))} (South Africa)\nPremium expires: ${formatEmailDate(until)} (South Africa)\nPayment reference: ${payment.m_payment_id}`;
      const notices = [{ recipient: user.email, subject: "Practice Online | Sandbox transaction confirmed", body: `Hi ${user.firstName || "Learner"},\n\nYour test payment has been processed successfully. Premium access is active.\n\n${period}\n\nThis is a test confirmation, not a tax invoice. ${recurring?"Monthly recurring test subscription payment.":"No automatic renewal has been set up."}\n\nKind regards,\nPractice Online Team` }];
      if (SUPPORT_NOTIFICATION_EMAIL && SUPPORT_NOTIFICATION_EMAIL.toLowerCase() !== String(user.email).toLowerCase()) notices.push({ recipient: SUPPORT_NOTIFICATION_EMAIL, subject: "Practice Online | Sandbox transaction verified", body: `A test payment has been verified and Premium access has been extended.\nLearner: ${user.fullName || user.firstName || "Learner"}\nEmail: ${user.email}\nLearner number: ${user.learnerNumber || user.studentNumber || "Not assigned"}\n\n${period}` });
      await PaymentConfirmationNotice.insertMany(notices, {session, ordered:true});
    });
    return res.status(200).send("OK");
  } catch(e) {console.error("PayFast ITN:",e.message);return res.status(500).send("Verification failed");}
  finally {if(session) await session.endSession();}
});
app.get("/api/payfast/status/:id",authRequired,async(req,res)=>{
  try {const payment=await Payment.findOne({m_payment_id:req.params.id,userId:req.user.userId}).select("status");if(!payment)return res.status(404).json({message:"Payment not found"});return res.json({status:payment.status});}catch(e){return res.status(500).json({message:"Could not check payment"});}
});


/* Learner-owned subscription details and payment history (read only). */
app.get("/api/subscriptions/me", authRequired, async (req, res) => {
  res.set("Cache-Control", "no-store");
  try {
    const user = await User.findById(req.user.userId).select("role accountType subscriptionStatus paidUntil premium premiumExpiresAt premiumActivatedAt trialActive trialStartDate trialEndDate").lean();
    if (!user || user.role !== "learner" || !["learner", "practice"].includes(user.accountType)) return res.status(403).json({message:"Learner account required."});
    const now = Date.now();
    const paidEnd = Math.max(user.subscriptionStatus === "active" ? Date.parse(user.paidUntil) || 0 : 0, user.premium === true ? Date.parse(user.premiumExpiresAt) || 0 : 0);
    const trialEnd = Date.parse(user.trialEndDate) || 0;
    const active = paidEnd > now;
    const trial = !active && user.trialActive === true && trialEnd > now;
    const legacy = await PORecurring.findById(user._id).lean();
    const external = await POExternalSubscription.findById(user._id).lean();
    const recurring = external || legacy;
    const latest = await Payment.findOne({userId:user._id,status:"COMPLETE"}).sort({updatedAt:-1,_id:-1}).select("amount m_payment_id updatedAt createdAt").lean();
    const initialPayment = recurring?.reference ? await Payment.findOne({userId:user._id,m_payment_id:recurring.reference,status:"COMPLETE"}).select("updatedAt createdAt").lean() : null;
    const subscriptionStartedAt = recurring?.startedAt || initialPayment?.updatedAt || null;
    const latestRefund=latest?await PORefundState.findOne({_id:latest.m_payment_id,userId:user._id}).lean():null;
    return res.json({subscriptionStartedAt,plan:active?"Premium":trial?"Free Trial":"No active plan", status:active||trial?"Active":"Expired", expiresAt:active?new Date(paidEnd):trial?new Date(trialEnd):latest&&Math.max(Date.parse(user.paidUntil)||0,Date.parse(user.premiumExpiresAt)||0)>0?new Date(Math.max(Date.parse(user.paidUntil)||0,Date.parse(user.premiumExpiresAt)||0)):trialEnd?new Date(trialEnd):null, trialStartedAt:user.trialStartDate||null, lastActivationAt:user.premiumActivatedAt||null, daysRemaining:active?Math.ceil((paidEnd-now)/86400000):trial?Math.ceil((trialEnd-now)/86400000):0, monthlyPrice:PO_PRICE, paymentProvider:latest?poProviderLabel(latest.m_payment_id):null, billingMode:poPSMode(external?.reference)||(recurring?'test':null), automaticRenewal:recurring?.state==="active", renewalState:recurring?.state||"none", nextExpectedAt:recurring?.state==="active"?recurring.nextExpectedAt:null, lastPayment:latest?{amount:latest.amount, reference:latest.m_payment_id, recordedAt:latest.updatedAt||latest.createdAt||null, sandbox:poTestReference(latest.m_payment_id),provider:poProviderLabel(latest.m_payment_id),refund:poRefundView(latestRefund)}:null});
  } catch(e) { console.error("Subscription lookup failed",e.message); return res.status(500).json({message:"Could not load subscription details."}); }
});
app.get("/api/subscriptions/payments", authRequired, async (req,res) => {
  res.set("Cache-Control", "no-store");
  try {
    const user=await User.findById(req.user.userId).select("role accountType").lean();
    if (!user || user.role!=="learner" || !["learner","practice"].includes(user.accountType)) return res.status(403).json({message:"Learner account required."});
    const page=Number(req.query.page||1);
    if (!Number.isSafeInteger(page)||page<1||page>10000) return res.status(400).json({message:"Invalid page."});
    const limit=20;
    const rows=await Payment.find({userId:user._id}).sort({createdAt:-1,_id:-1}).skip((page-1)*limit).limit(limit+1).select("m_payment_id amount status createdAt updatedAt").lean();
    const refundRows=await PORefundState.find({userId:user._id,_id:{$in:rows.slice(0,limit).map(r=>r.m_payment_id)}}).lean();
    const refundsByRef=new Map(refundRows.map(r=>[r._id,r]));
    return res.json({page,hasMore:rows.length>limit,payments:rows.slice(0,limit).map(r=>({reference:r.m_payment_id||"",amount:Number.isFinite(Number(r.amount))?Number(r.amount):null,status:r.status||"UNKNOWN",createdAt:r.createdAt||null,recordedAt:r.updatedAt||r.createdAt||null,mode:poPSMode(r.m_payment_id)||(poTestReference(r.m_payment_id)?'test':'legacy'),sandbox:poTestReference(r.m_payment_id),provider:poProviderLabel(r.m_payment_id),refund:poRefundView(refundsByRef.get(r.m_payment_id))}))});
  } catch(e) {console.error("Payment history lookup failed",e.message);return res.status(500).json({message:"Could not load payment history."});}
});

/* ------------------ ANNOUNCEMENTS ------------------ */

async function announcementManagerOnly(req, res, next) {
  try {
    const u = await User.findById(req.user.userId).select("role");
    if (!u) return res.status(401).json({ message: "User not found" });

    const role = String(u.role || "").toLowerCase().trim();

    if (!["admin", "editor", "tester"].includes(role)) {
      return res.status(403).json({ message: "Admin/editor/tester only" });
    }

    next();
  } catch {
    res.status(500).json({ message: "Server error" });
  }
}

// CREATE ANNOUNCEMENT
app.post("/api/announcements", authRequired, announcementManagerOnly, async (req, res) => {
  try {
    const {
      title,
      message,
      grade,
      category,
      isPublished,
      sendToStudents,
      urgentNotice,
      meetingLink,
      meetingDate,
      meetingTime,
      dueDate,
      quizStatus,
    } = req.body;

    if (!safeTrim(title)) {
      return res.status(400).json({ message: "Title is required." });
    }

    if (!safeTrim(message)) {
      return res.status(400).json({ message: "Message is required." });
    }

    const announcement = await Announcement.create({
      title: cleanSpaces(title),
      message: String(message).trim(),
      grade: normalizeAnnouncementGrade(grade),
      category: normalizeAnnouncementCategory(category),
      isPublished: typeof isPublished === "boolean" ? isPublished : true,
      sendToStudents: !!sendToStudents,
      urgentNotice: !!urgentNotice,
      meetingLink: String(meetingLink || "").trim(),
      meetingDate: String(meetingDate || "").trim(),
      meetingTime: String(meetingTime || "").trim(),
      dueDate: String(dueDate || "").trim(),
      quizStatus: String(quizStatus || "Open").trim(),
      createdBy: req.user.userId,
    });

    // sendToStudents = email/notification only
    if (announcement.sendToStudents) {
      try {
        let gradeNumbers = [];

        if (announcement.grade === "allGrades") {
          gradeNumbers = [8, 9, 10, 11, 12];
        } else {
          const n = Number(String(announcement.grade).replace("grade", ""));
          if (Number.isInteger(n)) gradeNumbers = [n];
        }

        const learners = await User.find({
          role: "learner",
          accountType: "learner",
          grade: { $in: gradeNumbers },
          email: { $exists: true, $ne: "" },
          emailVerified: true,
        }).select("email");

        const recipients = learners
          .map((u) => String(u.email || "").trim().toLowerCase())
          .filter(Boolean);

        if (recipients.length) {
          const subject = `New ${announcement.category} announcement`;

          const html = `
            <div style="font-family:Arial,sans-serif; line-height:1.6;">
              <p>Hello,</p>
              <p>A new announcement has been posted on Practice Online.</p>
              <p><b>${escapeEmailHtml(announcement.title)}</b></p>
              <p>${escapeEmailHtml(announcement.message)}</p>
              ${
                announcement.category === "class" || announcement.category === "all"
                  ? `
                    <p>
                      <b>Meeting date:</b> ${escapeEmailHtml(announcement.meetingDate || "Not set")}<br/>
                      <b>Meeting time:</b> ${escapeEmailHtml(announcement.meetingTime || "Not set")}<br/>
                      <b>Meeting link:</b> ${escapeEmailHtml(announcement.meetingLink || "Not set")}
                    </p>
                  `
                  : ""
              }
              ${
                announcement.category === "quiz" || announcement.category === "all"
                  ? `
                    <p>
                      <b>Due date:</b> ${escapeEmailHtml(announcement.dueDate || "Not set")}<br/>
                      <b>Status:</b> ${escapeEmailHtml(announcement.quizStatus || "Open")}
                    </p>
                  `
                  : ""
              }
              <p>Please log in to Practice Online to view the full announcement.</p>
            </div>
          `;

          const text = `${announcement.title}\n\n${announcement.message}`;

          await sendBulkEmail({
            recipients,
            subject,
            html,
            text,
          });
        }
      } catch (emailErr) {
        console.error("Announcement email send failed:", emailErr.message);
      }
    }

    return res.status(201).json({
      message: "Announcement created successfully.",
      announcement,
    });
  } catch (err) {
    console.error("POST /api/announcements error:", err.message);
    return res.status(500).json({ message: "Failed to create announcement." });
  }
});

// ======================================================
// LEADERBOARD
// Filters:
//   ?grade=8
//   ?period=thisWeek
//   ?period=lastWeek
//   ?period=1 ... 12  (January to December)
// Ranking:
//   total average across every attempted quiz in that period
// ======================================================
app.get("/api/leaderboard", authRequired, async (req, res) => {
  try {
    const currentUser = await User.findById(req.user.userId).select(
      "username fullName grade learnerNumber studentNumber role accountType"
    );

    if (!currentUser) {
      return res.status(401).json({ message: "User not found." });
    }

    const gradeQuery = String(req.query.grade || "").trim();
    const period = String(req.query.period || "thisWeek").trim();

    const resultFilter = {
      isAdminAttempt: { $ne: true }
    };

    // -----------------------------
    // TIME FILTER
    // -----------------------------
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    if (period === "thisWeek") {
      const day = todayStart.getDay();
      const diffToMonday = day === 0 ? 6 : day - 1;
      const weekStart = new Date(todayStart);
      weekStart.setDate(todayStart.getDate() - diffToMonday);

      resultFilter.createdAt = { $gte: weekStart };
    } else if (period === "lastWeek") {
      const day = todayStart.getDay();
      const diffToMonday = day === 0 ? 6 : day - 1;

      const thisWeekStart = new Date(todayStart);
      thisWeekStart.setDate(todayStart.getDate() - diffToMonday);

      const lastWeekStart = new Date(thisWeekStart);
      lastWeekStart.setDate(thisWeekStart.getDate() - 7);

      resultFilter.createdAt = {
        $gte: lastWeekStart,
        $lt: thisWeekStart,
      };
    } else {
      const monthNumber = Number(period);

      if (Number.isInteger(monthNumber) && monthNumber >= 1 && monthNumber <= 12) {
        const year = now.getFullYear();
        const monthStart = new Date(year, monthNumber - 1, 1);
        const nextMonthStart = new Date(year, monthNumber, 1);

        resultFilter.createdAt = {
          $gte: monthStart,
          $lt: nextMonthStart,
        };
      }
    }

    // -----------------------------
    // LOAD RESULTS
    // -----------------------------
    const results = await Result.find(resultFilter).select(
      "userId score total percent createdAt grade isAdminAttempt"
    );

    const userIds = [...new Set(
      results.map(r => String(r.userId || "")).filter(Boolean)
    )];

    const userFilter = {
      _id: { $in: userIds },
      role: "learner",
      accountType: "learner",
    };

    if (gradeQuery) {
      userFilter.grade = Number(gradeQuery);
    }

    // -----------------------------
    // LOAD USERS
    // -----------------------------
    const users = await User.find(userFilter).select(
      "username fullName name surname grade learnerNumber studentNumber province"
    );

    const userMap = new Map(users.map(u => [String(u._id), u]));

    // -----------------------------
    // GROUP RESULTS PER USER
    // -----------------------------
    const grouped = new Map();

    for (const r of results) {
      const uid = String(r.userId || "");
      if (!uid || !userMap.has(uid)) continue;

      const score = Number(r.score || 0);
      const total = Number(r.total || 0);

      const percent = Number.isFinite(Number(r.percent))
        ? Number(r.percent)
        : (total > 0 ? (score / total) * 100 : 0);

      if (!grouped.has(uid)) {
        grouped.set(uid, []);
      }

      grouped.get(uid).push(percent);
    }

    // -----------------------------
    // BUILD LEADERBOARD
    // -----------------------------
    let rows = [...grouped.entries()].map(([uid, percents]) => {
      const user = userMap.get(uid);
      const attempts = percents.length;

      const average = attempts
        ? percents.reduce((sum, n) => sum + n, 0) / attempts
        : 0;

      const best = attempts
        ? Math.max(...percents)
        : 0;

      return {
        userId: uid,
        username: user?.username || "",
        learnerNumber: user?.learnerNumber || user?.studentNumber || "",
        province: user?.province || "-",
        grade: user?.grade ? `Grade ${user.grade}` : "—",
        attempts,
        average: Math.round(average),
        best: Math.round(best),
      };
    });

    rows.sort((a, b) => {
      if (b.average !== a.average) return b.average - a.average;
      if (b.best !== a.best) return b.best - a.best;
      return b.attempts - a.attempts;
    });

    rows = rows.map((row, index) => ({
      ...row,
      rank: index + 1,
      isMe: String(row.userId) === String(req.user.userId),
    }));

    const me = rows.find(r => String(r.userId) === String(req.user.userId)) || null;

    return res.json({
      rows,
      me,
    });
  } catch (err) {
    console.error("GET /api/leaderboard error:", err.message);
    return res.status(500).json({ message: "Failed to load leaderboard." });
  }
});

// GET ANNOUNCEMENTS FOR LEARNERS / ADMIN
app.get("/api/announcements", authRequired, async (req, res) => {
  try {
    const currentUser = await User.findById(req.user.userId).select("role grade");
    if (!currentUser) {
      return res.status(401).json({ message: "User not found." });
    }

    const queryGrade = safeTrim(req.query.grade);
    const queryCategory = safeTrim(req.query.category);
    const q = safeTrim(req.query.q);

    const filter = {};

    if (isPrivilegedRole(currentUser.role) || ["editor"].includes(String(currentUser.role || "").toLowerCase())) {
      if (queryGrade) {
        filter.grade = normalizeAnnouncementGrade(queryGrade);
      }

      if (typeof req.query.isPublished !== "undefined") {
        filter.isPublished = String(req.query.isPublished) === "true";
      }
    } else {
      // IMPORTANT:
      // Published announcements must show in app even if sendToStudents = false
      filter.isPublished = true;

      const learnerGrade = gradeToAnnouncementGrade(currentUser.grade);
      filter.grade = { $in: [learnerGrade, "allGrades"] };
    }

    if (queryCategory) {
      const cat = normalizeAnnouncementCategory(queryCategory);
      if (cat !== "all") {
        filter.category = { $in: [cat, "all"] };
      }
    }

    if (q) {
      const rx = new RegExp(escapeRegex(q), "i");
      filter.$or = [{ title: rx }, { message: rx }];
    }

    const announcements = await Announcement.find(filter)
      .sort({ urgentNotice: -1, createdAt: -1 })
      .populate("createdBy", "username email role");

    const mapped = announcements.map((a) => stripAnnouncementForUser(a, req.user.userId));

    const generalAnnouncements = mapped.filter(
      (a) => a.category === "general" || a.category === "all"
    );

    const classAnnouncements = mapped.filter(
      (a) => a.category === "class" || a.category === "all"
    );

    const quizAnnouncements = mapped.filter(
      (a) => a.category === "quiz" || a.category === "all"
    );

    const latestUrgent = mapped.find((a) => a.urgentNotice);

    return res.json({
      updatedAt: mapped[0]?.updatedAt || null,
      urgentNotice: latestUrgent?.message || "",
      weeklyFocus: latestUrgent?.title || "",
      generalAnnouncements,
      classAnnouncements,
      quizAnnouncements,
      announcements: mapped,
    });
  } catch (err) {
    console.error("GET /api/announcements error:", err.message);
    return res.status(500).json({ message: "Failed to load announcements." });
  }
});

// ADMIN LIST
app.get("/api/announcements/admin/list", authRequired, announcementManagerOnly, async (req, res) => {
  try {
    const items = await Announcement.find({})
      .sort({ createdAt: -1 })
      .populate("createdBy", "username email");

    return res.json(items);
  } catch (err) {
    console.error("GET /api/announcements/admin/list error:", err.message);
    return res.status(500).json({ message: "Failed to load admin announcements." });
  }
});

// PROFILE SUMMARY
app.get("/api/announcements/profile-summary", authRequired, async (req, res) => {
  try {
    const currentUser = await User.findById(req.user.userId).select("role grade");
    if (!currentUser) {
      return res.status(401).json({ message: "User not found." });
    }

    let gradeFilter = ["allGrades"];

    if (!isPrivilegedRole(currentUser.role) && String(currentUser.role || "").toLowerCase() !== "editor") {
      gradeFilter = [gradeToAnnouncementGrade(currentUser.grade), "allGrades"];
    }

    // IMPORTANT:
    // Do NOT filter by sendToStudents here.
    // Published in-app announcements must still count and show.
    const baseFilter = {
      isPublished: true,
      grade: { $in: gradeFilter },
    };

    const latest = await Announcement.findOne(baseFilter).sort({ createdAt: -1 });
    const count = await Announcement.countDocuments(baseFilter);

    return res.json({
      count,
      latest: latest
        ? {
            _id: latest._id,
            title: latest.title,
            message: latest.message,
            category: latest.category,
            createdAt: latest.createdAt,
          }
        : null,
    });
  } catch (err) {
    console.error("GET /api/announcements/profile-summary error:", err.message);
    return res.status(500).json({ message: "Failed to load announcement summary." });
  }
});

// UPDATE ANNOUNCEMENT
app.put("/api/announcements/:id", authRequired, announcementManagerOnly, async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid announcement id." });
    }

    const announcement = await Announcement.findById(id);
    if (!announcement) {
      return res.status(404).json({ message: "Announcement not found." });
    }

    const {
      title,
      message,
      grade,
      category,
      isPublished,
      sendToStudents,
      urgentNotice,
      meetingLink,
      meetingDate,
      meetingTime,
      dueDate,
      quizStatus,
    } = req.body;

    announcement.title = cleanSpaces(title ?? announcement.title);
    announcement.message = String(message ?? announcement.message).trim();
    announcement.grade = normalizeAnnouncementGrade(grade ?? announcement.grade);
    announcement.category = normalizeAnnouncementCategory(category ?? announcement.category);

    if (typeof isPublished === "boolean") announcement.isPublished = isPublished;
    if (typeof sendToStudents === "boolean") announcement.sendToStudents = sendToStudents;
    if (typeof urgentNotice === "boolean") announcement.urgentNotice = urgentNotice;

    announcement.meetingLink = String(meetingLink ?? announcement.meetingLink ?? "").trim();
    announcement.meetingDate = String(meetingDate ?? announcement.meetingDate ?? "").trim();
    announcement.meetingTime = String(meetingTime ?? announcement.meetingTime ?? "").trim();
    announcement.dueDate = String(dueDate ?? announcement.dueDate ?? "").trim();
    announcement.quizStatus = String(quizStatus ?? announcement.quizStatus ?? "Open").trim();

    await announcement.save();

    return res.json({
      message: "Announcement updated successfully.",
      announcement,
    });
  } catch (err) {
    console.error("PUT /api/announcements/:id error:", err.message);
    return res.status(500).json({ message: "Failed to update announcement." });
  }
});

// DELETE ANNOUNCEMENT
app.delete("/api/announcements/:id", authRequired, announcementManagerOnly, async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid announcement id." });
    }

    const deleted = await Announcement.findByIdAndDelete(id);

    if (!deleted) {
      return res.status(404).json({ message: "Announcement not found." });
    }

    return res.json({ message: "Announcement deleted successfully." });
  } catch (err) {
    console.error("DELETE /api/announcements/:id error:", err.message);
    return res.status(500).json({ message: "Failed to delete announcement." });
  }
});

// ===============================================
// RESPOND TO CLASS ANNOUNCEMENT (AVAILABLE / UNAVAILABLE)
// ===============================================
app.post("/api/announcements/:id/respond", authRequired, async (req, res) => {
  try {
    const { response } = req.body;

    // validate
    if (!["accepted", "rejected"].includes(String(response))) {
      return res.status(400).json({ message: "Invalid response." });
    }

    const announcement = await Announcement.findById(req.params.id);

    if (!announcement) {
      return res.status(404).json({ message: "Announcement not found." });
    }

    // only allow class announcements
    if (announcement.category !== "class" && announcement.category !== "all") {
      return res.status(400).json({ message: "Not allowed for this announcement." });
    }

    const userId = req.user.userId;

    // check if already responded
    const existing = announcement.responses.find(
      (r) => String(r.student) === String(userId)
    );

    if (existing) {
      existing.response = response;
      existing.respondedAt = new Date();
    } else {
      announcement.responses.push({
        student: userId,
        response,
        respondedAt: new Date(),
      });
    }

    await announcement.save();

    return res.json({
      message: "Response saved successfully.",
      myResponse: response,
    });

  } catch (err) {
    console.error("RESPOND ERROR:", err.message);
    return res.status(500).json({ message: "Failed to save response." });
  }
});
// ADMIN VIEW RESPONSES FOR ONE ANNOUNCEMENT
app.get("/api/announcements/:id/responses", authRequired, announcementManagerOnly, async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid announcement id." });
    }

    const announcement = await Announcement.findById(id).populate(
      "responses.student",
      "fullName username email grade studentNumber"
    );

    if (!announcement) {
      return res.status(404).json({ message: "Announcement not found." });
    }

    return res.json({
      announcementId: announcement._id,
      title: announcement.title,
      category: announcement.category,
      responses: announcement.responses || [],
    });
  } catch (err) {
    console.error("GET /api/announcements/:id/responses error:", err.message);
    return res.status(500).json({ message: "Failed to load responses." });
  }
});



/* ------------------ ACCESS + PAYMENT ROUTES ------------------ */
// Legacy client-side activation must never grant access.
app.post(["/api/access/activate-paid-access", "/api/payments/activate-paid-access"], (_req, res) => res.status(403).json({message: "Direct paid access activation is disabled. Paid access requires a verified payment."}));
app.use("/api/access", accessRoutes);
app.use("/api/employees", employeesRoutes);
app.use("/api/tutors", tutorRoutes);
app.use("/api/manual-payments", (_req, res) => res.status(410).json({message: "Manual payments have been retired. Subscribe with Paystack."}));
app.use("/api/enrollments", enrollmentRoutes);
app.use("/api/opportunities", opportunitiesRoutes);
app.use("/api/support", supportRoutes);
app.use("/api/request-quote", requestQuoteRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/tasks", tasksRoutes);
// Dynamic Practice is available to signed-in learners, testers and admins.
// Keep the shared adminOnly middleware unchanged for administrative routes.
async function dynamicPracticeUserOnly(req, res, next) {
  try {
    const user = await User.findById(req.user.userId).select("role");
    if (!user) {
      return res.status(401).json({ message: "User account not found" });
    }

    const role = String(user.role || "").trim().toLowerCase();
    if (!["admin", "tester", "learner"].includes(role)) {
      return res.status(403).json({ message: "Dynamic Practice access denied" });
    }

    return next();
  } catch (error) {
    console.error("Dynamic Practice authentication error:", error);
    return res.status(500).json({ message: "Server error" });
  }
}

app.use("/api/dynamic-practice", createDynamicPracticeRoutes(authRequired, dynamicPracticeUserOnly));

/* ------------------ SUPPORT MODEL ------------------ */
const SupportRequestSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    fullName: String,
    username: String,
    email: String,
    subject: { type: String, default: "Maths" },
    requestType: String,
    requestFollowUp: String,
    changeAccount: {
      currentAccountType: String,
      newAccountType: String,
    },
    contact: String,
    message: { type: String, required: true },
    status: { type: String, default: "open" },
  },
  { timestamps: true }
);

const SupportRequest =
  mongoose.models.SupportRequest ||
  mongoose.model("SupportRequest", SupportRequestSchema);

/* ------------------ SUPPORT ROUTE ------------------ */
app.post("/api/support", authRequired, async (req, res) => {
  try {
    const {
      subject,
      requestType,
      requestFollowUp,
      changeAccount,
      message,
      contact,
    } = req.body || {};

    if (!requestType) {
      return res.status(400).json({ message: "Request type is required." });
    }

    if (requestType === "Other" && !requestFollowUp) {
      return res.status(400).json({ message: "Please specify your request." });
    }

    if (requestType === "Change of account") {
      if (
        !changeAccount?.currentAccountType ||
        !changeAccount?.newAccountType
      ) {
        return res.status(400).json({ message: "Select both account types." });
      }

      if (
        changeAccount.currentAccountType ===
        changeAccount.newAccountType
      ) {
        return res.status(400).json({
          message: "Cannot change to the same account type.",
        });
      }
    }

    if (!message) {
      return res.status(400).json({ message: "Message is required." });
    }

    const user = await User.findById(req.user.userId);

    const saved = await SupportRequest.create({
      userId: user._id,
      fullName: user.fullName,
      username: user.username,
      email: user.email,
      subject: subject || "Maths",
      requestType,
      requestFollowUp: requestType === "Other" ? requestFollowUp : "",
      changeAccount:
        requestType === "Change of account" ? changeAccount : null,
      contact,
      message,
    });

    return res.status(201).json({
      message: "Support request submitted successfully.",
      id: saved._id,
    });
  } catch (err) {
    console.error("Support error:", err.message);
    return res.status(500).json({ message: "Failed to submit request." });
  }
});
/* ------------------ OPTIONAL: FRIENDLY 404 FOR API ------------------ */
app.use("/api", (req, res) => {
  res.status(404).json({ message: "API route not found" });
});

/* ------------------ ERROR HANDLER (CORS ETC.) ------------------ */
app.use((err, req, res, next) => {
  if (String(err?.message || "").startsWith("CORS blocked:")) {
    return res.status(403).json({ message: err.message });
  }
  console.error("Unhandled error:", err?.message || err);
  res.status(500).json({ message: "Server error" });
});

/* ------------------ DB + START ------------------ */
const PORT = process.env.PORT || 5000;

mongoose
  .connect(process.env.MONGO_URI)
  .then(async () => {
    console.log("MongoDB connected");
    setInterval(autoPublishScheduledQuizzes, 60 * 1000);

    await initializeUnattemptedQuizReminderScheduler();

    setInterval(() => {
      runDueUnattemptedQuizReminderJob().catch((error) => {
        console.error("Quiz reminder scheduler error:", error.message);
      });
    }, 30 * 60 * 1000);

    runDueUnattemptedQuizReminderJob().catch((error) => {
      console.error("Initial quiz reminder scheduler check failed:", error.message);
    });

    await PORefundState.createCollection();
    await PORefundState.init();
    await PaymentConfirmationNotice.createCollection();
    await PaymentConfirmationNotice.init();
    const checkPaymentNotices = () => deliverDeletionNotices(PaymentConfirmationNotice).catch(error => console.error("Payment confirmation email worker failed", error.message));
    setInterval(checkPaymentNotices, 30000);
    checkPaymentNotices();
    await AccountDeletionNotice.init();
    const checkDeletionNotices = () => deliverDeletionNotices().catch(error => console.error("Deletion notification worker failed", error.message));
    setInterval(checkDeletionNotices, 30000);
    checkDeletionNotices();
    app.listen(PORT, () => console.log(`Server running on ${PORT}`));
  })
  .catch((err) => console.error("Mongo error:", err.message));
