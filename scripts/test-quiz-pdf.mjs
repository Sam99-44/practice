// Local smoke test; no MongoDB, authentication tokens or live quiz data required.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { checkDownloadAccess, loadQuizImages, buildQuizPdfHtml, renderPdf } from '../routes/quizDownloads.js';

const diagram = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="150" viewBox="0 0 300 150"><rect x="55" y="30" width="190" height="90" fill="white" stroke="#111827" stroke-width="2"/><text x="150" y="20" font-size="13" text-anchor="middle">8 cm</text><text x="250" y="80" font-size="13">4 cm</text></svg>';
const imageUrl = `data:image/svg+xml;base64,${Buffer.from(diagram).toString('base64')}`;
const quiz = {
  assessmentCode: 'DEMO-G9', title: 'PDF demonstration', topic: 'Mathematics practice', grade: 9,
  subject: 'Mathematics', curriculum: 'CAPS', paper: 'paper1', contentType: 'quiz', practiceCategory: 'textbook',
  practiceLevel: 'advanced', accessLevel: 'standard', isPublished: true, timeLimitMinutes: 20,
  instructions: 'This is test content only, not a live Practice Online assessment.',
  questions: [
    {type:'note',points:0,text:'Use the following table.\n[[TABLE title="Number of books read" align=center]]\nBooks | Frequency\n1 | 2\n2 | 4\n3 | 3\n4 | 1\n[[/TABLE]]'},
    {type:'mcq',points:2,text:'Calculate the mean number of books read.',options:['\\(\\frac{23}{10}\\)','\\(\\frac{24}{10}\\)','2','3'],correctIndexes:[0],solution:'***Formula***\n\\[\\text{Mean}=\\frac{\\sum fx}{\\sum f}\\]\n***Calculations***\n\\[\\frac{23}{10}=2.3\\]\n***Final Answer***\n2.3 books.'},
    {type:'text',points:2,text:'Calculate the area of the rectangle.',imageUrl,imageAlt:'Rectangle measuring 8 cm by 4 cm',answerSuffix:'cm²',correctText:'32',solution:'\\[A=8\\times4=32\\text{ cm}^2\\]'},
    {type:'fill',points:2,text:'The mode is [[blank]] and the range is [[blank]].',fillAnswers:['2','3'],solution:'Mode = 2; range = 4 - 1 = 3.'},
    {type:'note',points:0,text:'[[GRAPH type=bar title="Survey results" x="Category" y="Frequency"]]\nA | 4\nB | 7\nC | 5\n[[/GRAPH]]'},
    {type:'dropdown',points:1,text:'Which category has the largest frequency?',options:['A','B','C'],correctText:'B',solution:'Category B has the highest bar.'},
    ...Array.from({length:6},(_,i)=>({type:'text',points:1,text:`Calculate \\(${i+2}\\times7\\).`,correctText:String((i+2)*7),solution:`\\[${i+2}\\times7=${(i+2)*7}\\]`}))
  ]
};
const learner = {role:'learner',accountType:'learner',grade:9};
assert.doesNotThrow(()=>checkDownloadAccess(quiz,learner,'questions'));
assert.throws(()=>checkDownloadAccess(quiz,{...learner,grade:8},'memo'),e=>e.status===403);
assert.throws(()=>checkDownloadAccess({...quiz,isPublished:false},learner,'questions'),e=>e.status===403);
assert.throws(()=>checkDownloadAccess({...quiz,accessLevel:'premium'},learner,'questions'),e=>e.status===403);
assert.throws(()=>checkDownloadAccess({...quiz,marksReleaseAt:new Date(Date.now()+3600000)},learner,'memo'),e=>e.status===403);
const images = await loadQuizImages(quiz,AbortSignal.timeout(10000));
await mkdir('.cache/quiz-pdf-test',{recursive:true});
for(const kind of ['questions','memo']){
  const html = await buildQuizPdfHtml(quiz,kind,images);
  assert.match(html,/<mjx-container/);assert.match(html,/generatedNoteTable/);assert.match(html,/data:image\/svg\+xml;base64/);assert.match(html,/class="fill-blank"/);
  if(kind==='questions') assert.doesNotMatch(html,/class="solution"/);
  else assert.match(html,/Recorded answer/);
  const pdf=await renderPdf(html,quiz.assessmentCode,AbortSignal.timeout(40000));
  assert.equal(pdf.subarray(0,5).toString(),'%PDF-');
  const file=`.cache/quiz-pdf-test/${kind}.pdf`;
  await writeFile(file,pdf); console.log('Created',file,pdf.length,'bytes');
}
console.log('PDF smoke test passed. Open the two files and inspect the watermark, images, equations and page numbers.');
