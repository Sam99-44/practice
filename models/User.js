Account testing checklist
0 of 10 passed
[ ] Update first name and surname
[ ] Update username
[ ] Update grade and curriculum
[ ] Confirm changes remain after signing out and signing in
[ ] Receive deletion verification code
[ ] Reject incorrect verification code
[ ] Delete a test learner account
[ ] Receive learner confirmation email
[ ] Receive company notification email
[ ] Confirm deleted account can no longer sign in
Important: Use a test account first. Account deletion requires MongoDB transaction support. Accounts with payment history or active paid access are blocked from self-service deletion until we complete the subscription review.

The code has passed syntax checks, but live database operations, imported authentication middleware, remaining associated data and actual email delivery still require integration testing.
server-accounts-updated.txtDocumentUser-accounts-updated.txtDocumentlearning-content-accounts-updated.txtDocument


Medium

      User accounts updated
 
import mongoose from "mongoose";

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const saPhoneRegex = /^\+27[6-8][0-9]{8}$/;

const UserSchema = new mongoose.Schema(
  {
    username: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      validate: {
        validator(value) {
          return emailRegex.test(
            String(value || "")
              .trim()
              .toLowerCase()
          );
        },
        message: "Please enter a valid email address.",
      },
    },

    passwordHash: {
      type: String,
      /*
       * Normal email/password accounts still require a password.
       * A verified OAuth account (Google or Microsoft) is allowed to exist without one.
       */
      required: function () {
        return !(
          this.emailVerified === true &&
          !String(this.passwordHash || "").trim()
        );
      },
      default: "",
    },

    role: {
      type: String,
      enum: ["learner", "admin", "editor", "tester"],
      default: "learner",
    },

    accountType: {
      type: String,
      enum: ["learner", "practice", "guest"],
      required: true,
      trim: true,
      lowercase: true,
    },

    enrollmentStatus: {
      type: String,
      enum: ["not_required", "pending", "enrolled"],
      default: "not_required",
    },

    /*
     * Normal registration is considered complete immediately.
     * New Google/OAuth users are explicitly created with this set to false
     * and must finish the guided profile questions before entering the hub.
     */
    onboardingCompleted: {
      type: Boolean,
      default: true,
    },

    firstName: {
      type: String,
      default: "",
      trim: true,
      maxlength: 80,
    },

    surname: {
      type: String,
      default: "",
      trim: true,
      maxlength: 80,
    },

    fullName: {
      type: String,
      trim: true,
      default: "",
      maxlength: 180,
    },

    grade: {
      type: Number,
      default: null,
      min: 8,
      max: 12,
    },

    curriculum: {
      type: String,
      enum: ["CAPS", "IEB", ""],
      default: "",
      trim: true,
    },

    schoolName: {
      type: String,
      default: "",
      trim: true,
      maxlength: 180,
    },

    currentMarkRange: {
      type: String,
      enum: [
        "",
        "0-29",
        "30-39",
        "40-49",
        "50-59",
        "60-69",
        "70-79",
        "80-100",
      ],
      default: "",
      trim: true,
    },

    howDidYouHearAboutUs: {
      type: String,
      enum: [
        "",
        "tiktok",
        "facebook",
        "referral",
        "family_friends",
        "google_search",
        "whatsapp",
        "school_teacher",
        "other",
      ],
      default: "",
      trim: true,
    },

    howDidYouHearAboutUsOther: {
      type: String,
      default: "",
      trim: true,
      maxlength: 120,
    },

    guestReasons: {
      type: [String],
      default: [],
    },

    otherReason: {
      type: String,
      default: "",
      maxlength: 120,
      trim: true,
    },

    guestMessage: {
      type: String,
      default: "",
      maxlength: 255,
      trim: true,
    },

    studentNumber: {
      type: String,
      default: null,
      trim: true,
    },

    learnerNumber: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
    },

    profileHeadline: {
      type: String,
      trim: true,
      default: "",
    },

    profilePhoto: {
      type: String,
      trim: true,
      default: "",
    },

    province: {
      type: String,
      default: "",
      trim: true,
    },

    district: {
      type: String,
      default: "",
      trim: true,
    },

    gender: {
      type: String,
      enum: ["female", "male", "prefer_not_to_say", "other", ""],
      default: "",
    },

    cellphone: {
      type: String,
      /*
       * Google learners are created before the onboarding questions run,
       * so cellphone can initially be empty. Normal registration is still
       * enforced by the pre-validation rules below.
       */
      required: false,
      default: "",
      trim: true,
    },

    phoneVerified: {
      type: Boolean,
      default: false,
    },

    phoneOtpHash: {
      type: String,
      default: null,
    },

    phoneOtpExpiresAt: {
      type: Date,
      default: null,
    },

    phoneVerifiedAt: {
      type: Date,
      default: null,
    },

    guardianCellphone: {
      type: String,
      default: "",
      trim: true,
    },

    emailVerified: {
      type: Boolean,
      default: false,
    },

    verifyTokenHash: {
      type: String,
      default: null,
    },

    verifyTokenExpiresAt: {
      type: Date,
      default: null,
    },

    trialActive: {
      type: Boolean,
      default: true,
    },

    trialStartDate: {
      type: Date,
      default: null,
    },

    trialEndDate: {
      type: Date,
      default: null,
    },

    trialExpiredAt: {
      type: Date,
      default: null,
    },

    premium: {
      type: Boolean,
      default: false,
    },

    premiumActivatedAt: {
      type: Date,
      default: null,
    },

    premiumExpiresAt: {
      type: Date,
      default: null,
    },

    subscriptionStatus: {
      type: String,
      enum: ["none", "active", "expired"],
      default: "none",
    },

    paidUntil: {
      type: Date,
      default: null,
    },

    lastPaymentId: {
      type: String,
      default: "",
      trim: true,
    },

    accountDeletionCodeHash: { type: String, default: null, select: false },
    accountDeletionExpiresAt: { type: Date, default: null, select: false },
    accountDeletionAttempts: { type: Number, default: 0, select: false },
    accountDeletionSentAt: { type: Date, default: null, select: false },
    accountDeletionEmail: { type: String, default: null, select: false },

    resetPasswordTokenHash: {
      type: String,
      default: null,
    },

    resetPasswordExpires: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

UserSchema.virtual("accessStatus").get(function () {
  const now = Date.now();

  const paidUntilActive =
    this.paidUntil &&
    new Date(this.paidUntil).getTime() > now;

  const premiumExpiryActive =
    this.premiumExpiresAt &&
    new Date(this.premiumExpiresAt).getTime() > now;

  if (
    this.premium === true ||
    paidUntilActive ||
    premiumExpiryActive
  ) {
    return "active";
  }

  const trialIsActive =
    this.trialActive === true &&
    this.trialEndDate &&
    new Date(this.trialEndDate).getTime() >= now;

  if (trialIsActive) {
    return "trial";
  }

  return "expired";
});

UserSchema.virtual("trialDaysLeft").get(function () {
  if (!this.trialEndDate) return 0;

  const diff =
    new Date(this.trialEndDate).getTime() - Date.now();

  if (diff <= 0) return 0;

  return Math.ceil(diff / (1000 * 60 * 60 * 24));
});

UserSchema.pre("validate", function (next) {
  try {
    /*
     * OAuth creates an email-verified user before the learner has
     * answered the onboarding questions. Such an account has no password.
     * Allow that temporary incomplete state so the profile wizard can run.
     */
    const isPasswordlessVerifiedAccount =
      this.emailVerified === true &&
      !String(this.passwordHash || "").trim();

    if (this.email) {
      this.email = String(this.email)
        .trim()
        .toLowerCase();
    }

    if (this.username) {
      this.username = String(this.username).trim();
    }

    if (this.accountType) {
      this.accountType = String(this.accountType)
        .trim()
        .toLowerCase();
    }

    if (this.firstName) {
      this.firstName = String(this.firstName).trim();
    }

    if (this.surname) {
      this.surname = String(this.surname).trim();
    }

    if (this.fullName) {
      this.fullName = String(this.fullName).trim();
    }

    if (!this.fullName && (this.firstName || this.surname)) {
      this.fullName = `${this.firstName || ""} ${this.surname || ""}`
        .replace(/\s+/g, " ")
        .trim();
    }

    if (this.schoolName) {
      this.schoolName = String(this.schoolName).trim();
    }

    if (this.currentMarkRange) {
      this.currentMarkRange = String(
        this.currentMarkRange
      ).trim();
    }

    if (this.howDidYouHearAboutUs) {
      this.howDidYouHearAboutUs = String(
        this.howDidYouHearAboutUs
      )
        .trim()
        .toLowerCase();
    }

    if (this.howDidYouHearAboutUsOther) {
      this.howDidYouHearAboutUsOther = String(
        this.howDidYouHearAboutUsOther
      ).trim();
    }

    if (this.profileHeadline) {
      this.profileHeadline = String(
        this.profileHeadline
      ).trim();
    }

    if (this.profilePhoto) {
      this.profilePhoto = String(
        this.profilePhoto
      ).trim();
    }

    if (this.province) {
      this.province = String(this.province).trim();
    }

    if (this.district) {
      this.district = String(this.district).trim();
    }

    if (this.otherReason) {
      this.otherReason = String(this.otherReason).trim();
    }

    if (this.guestMessage) {
      this.guestMessage = String(this.guestMessage).trim();
    }

    if (this.cellphone) {
      this.cellphone = String(this.cellphone)
        .replace(/\s+/g, "")
        .trim();
    }

    if (this.guardianCellphone) {
      this.guardianCellphone = String(
        this.guardianCellphone
      )
        .replace(/\s+/g, "")
        .trim();
    }

    if (!this.cellphone) {
      if (!isPasswordlessVerifiedAccount) {
        return next(
          new Error("Cellphone number is required.")
        );
      }
    } else if (!saPhoneRegex.test(this.cellphone)) {
      return next(
        new Error(
          "Please enter a valid South African cellphone number. Example: +27821234567"
        )
      );
    }

    if (
      this.guardianCellphone &&
      !saPhoneRegex.test(this.guardianCellphone)
    ) {
      return next(
        new Error(
          "Please enter a valid guardian cellphone number. Example: +27821234567"
        )
      );
    }

    const isLearner =
      this.accountType === "learner";
    const isPractice =
      this.accountType === "practice";
    const isGuest =
      this.accountType === "guest";

    if (isLearner || isPractice) {
      if (!isPasswordlessVerifiedAccount) {
        if (
          this.grade === null ||
          this.grade === undefined ||
          this.grade === ""
        ) {
          return next(
            new Error(
              "Grade is required for learner and practice accounts."
            )
          );
        }

        if (!this.curriculum) {
          return next(
            new Error(
              "Curriculum is required for learner and practice accounts."
            )
          );
        }
      } else {
        /*
         * An OAuth learner may be incomplete only while onboarding.
         * If values are already supplied, normal schema min/max/enum rules
         * still validate them automatically.
         */
      }
    }

    if (isLearner) {
      if (!isPasswordlessVerifiedAccount || this.onboardingCompleted === true) {
        if (!String(this.howDidYouHearAboutUs || "").trim()) {
          return next(
            new Error(
              "Please tell us how you heard about Practice Online."
            )
          );
        }

        if (
          this.howDidYouHearAboutUs === "other" &&
          !String(this.howDidYouHearAboutUsOther || "").trim()
        ) {
          return next(
            new Error(
              "Please specify how you heard about Practice Online."
            )
          );
        }
      }

      if (
        this.isNew &&
        (!this.enrollmentStatus ||
          this.enrollmentStatus === "not_required")
      ) {
        this.enrollmentStatus = "pending";
      }
    }

    if (isPractice) {
      this.enrollmentStatus = "not_required";
      this.guardianCellphone = "";
      this.schoolName = "";
      this.currentMarkRange = "";
      this.howDidYouHearAboutUs = "";
      this.howDidYouHearAboutUsOther = "";
      this.guestReasons = [];
      this.otherReason = "";
      this.guestMessage = "";
    }

    if (isGuest) {
      this.grade = null;
      this.curriculum = "";
      this.gender = "";
      this.studentNumber = null;
      this.learnerNumber = undefined;
      this.guardianCellphone = "";
      this.schoolName = "";
      this.currentMarkRange = "";
      this.howDidYouHearAboutUs = "";
      this.howDidYouHearAboutUsOther = "";
      this.enrollmentStatus = "not_required";

      if (!this.province) {
        return next(
          new Error(
            "Province is required for guest accounts."
          )
        );
      }

      if (!this.district) {
        return next(
          new Error(
            "District is required for guest accounts."
          )
        );
      }

      if (
        !Array.isArray(this.guestReasons) ||
        this.guestReasons.length === 0
      ) {
        return next(
          new Error(
            "Please select at least one reason for visiting."
          )
        );
      }

      if (
        this.guestReasons.includes("other") &&
        !String(this.otherReason || "").trim()
      ) {
        return next(
          new Error(
            "Please specify your reason for visiting."
          )
        );
      }

      if (
        String(this.otherReason || "").length > 120
      ) {
        return next(
          new Error(
            "Other reason cannot exceed 120 characters."
          )
        );
      }

      if (
        String(this.guestMessage || "").length > 255
      ) {
        return next(
          new Error(
            "Guest message cannot exceed 255 characters."
          )
        );
      }
    }

    next();
  } catch (error) {
    next(error);
  }
});

export default mongoose.model("User", UserSchema);
