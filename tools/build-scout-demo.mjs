// Rebuild with node tools/build-scout-demo.mjs /path/to/scout-app
// Compile the original board, table, notes and job dialogs without account,
// persistence, analytics, network clients or job import. No production data.
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

if (!process.argv[2]) throw Error('Pass the path to the Scoutboard checkout.');
const app = resolve(process.argv[2]);
const source = await readFile(resolve(app, 'src/App.jsx'), 'utf8');
// Pin the source so changed line ranges can never silently pull in new code.
if (createHash('sha256').update(source).digest('hex') !== '46093735823fbc3e51ba53fbc17d543036fabb63580f5b5e6dd57d2b4ea53767') {
  throw Error('Scoutboard changed. Review the component boundaries before rebuilding.');
}
const lines = source.split('\n');
const part = (first, last) => lines.slice(first - 1, last).join('\n');
const demo = `
${part(1,2)}
import React from 'react';
import {createRoot} from 'react-dom/client';
${part(44,159)}
// Reuse Scout's editable estimate UI with a fixed example, without the AI client.
${part(161,180)}
function InterviewDifficultySection({job, onUpdate, T, css}) {
  const data = job.interviewDifficulty;
  ${part(186,228)}
  const aiDisclaimer = <small style={{display:"block",marginTop:12,color:T.textSec}}>Sample AI estimate. Confirm the rounds with your recruiter.</small>;
  ${part(308,397).replaceAll('title={onUpdate ? "Click to edit" : undefined}', 'tabIndex={0} title="Click to edit" onKeyDown={e => { if (e.key === "Enter") e.currentTarget.click(); }}')}
  ${part(403,406)}
${part(408,421)}
${part(955,1110)}
${part(1185,1366)}

const examples = [
  ['Meta Platforms, Inc.', 'meta.com', 'Senior Product Designer', 'interested', 'high', 'New York, Menlo Park', '$139,000 – $199,000'],
  ['Thumbtack', 'thumbtack.com', 'Product Designer, Marketplace', 'rejected', 'medium', 'Remote, Ontario', '$138,000 – $170,000'],
  ['Adobe Inc.', 'adobe.com', 'Staff Product Designer, Document Cloud GenAI', 'applied', 'high', 'Remote', '$146,300 – $274,300'],
  ['Stripe', 'stripe.com', 'Product Designer, Payments', 'applied', 'medium', 'Remote in Canada and/or Toronto', 'CA$163,900 – CA$245,900'],
  ['DoorDash', 'doordash.com', 'Senior Product Designer, Order Experience', 'rejected', 'medium', 'New York, NY; San Francisco, CA', '$124,400 – $183,000 USD'],
  ['Uber Technologies, Inc.', 'uber.com', 'Senior Product Designer - Gifting', 'interviewing', 'medium', 'San Francisco, California, USA', 'USD $150,000 – USD $200,000'],
  ['Etsy, Inc.', 'etsy.com', 'Staff Product Designer', 'rejected', 'medium', 'Brooklyn, New York, US', '$181,000 – $235,000'],
  ['Vanta', 'vanta.com', 'Senior Product Designer, AI Platform', 'offer', 'medium', 'Remote U.S.', 'USD $215,000']
];
const sampleCompanies = [...new Map(examples.map(([name, website]) => [website, { id: website, website, name }])).values()];
// Demonstration data only. The interview stages mirror the published Scout walkthrough.
const sampleInterview = {
  intensity: 4,
  stages: ['Recruiter screen', 'Portfolio presentation', 'App critique', 'Whiteboard challenge', 'Behavioural interview'],
  summary: 'Expect questions about how you made design decisions and worked with your team. Prepare a portfolio example that shows your individual contribution and practise critiquing a familiar app.'
};
const sampleNotes = {
  'meta.com': [['interested', 1, 'Ask the recruiter how much time to leave for portfolio questions.']],
  'thumbtack.com': [
    ['interviewing', 9, 'They asked which parts of the redesign I owned.'],
    ['rejected', 2, 'The panel wanted to hear more about my decisions. Start with the two options I considered.']
  ],
  'stripe.com': [['applied', 6, 'Sent the payments case study with my application.']],
  'doordash.com': [['interviewing', 5, 'The hiring manager asked what I personally changed after the pilot.'], ['rejected', 3, 'They liked the pilot but couldn’t tell which changes I drove. Show the decision I made after launch.']],
  'uber.com': [['interviewing', 4, 'They asked where my work ended and the platform team took over.']],
  'etsy.com': [['interviewing', 3, 'Prepare a shorter walkthrough for the craft review.'], ['rejected', 1, 'The team wanted a clearer example of how I influenced the roadmap. Add the options I took to the PM.']],
  'vanta.com': [['offer', 1, 'Ask about the first project and who I would work with.']]
};
const daysAgo = days => new Date(Date.now() - days * 86400000).toISOString();
const sampleJobs = examples.map(([, companyId, title, status, priority, location, salary], i) => ({
  id: String(i+1), companyId, title, status, priority, location, salary, addedAt: daysAgo(12),
  interviewDifficulty: companyId === 'meta.com' ? sampleInterview : null,
  notes: (sampleNotes[companyId] || []).map(([stage, days, text]) => ({
    id: companyId + stage, stage, text, createdAt: daysAgo(days),
    ...(stage === 'rejected' && {type:'stage_change', previousStage:'interviewing'})
  }))
}));
function App() {
  const theme = location.hash === '#dark' ? 'dark' : 'light';
  const [companies, setCompanies] = useState(sampleCompanies);
  const [jobs, setJobs] = useState(sampleJobs);
  const brandColorsByDomain = { 'uber.com':'#000000', 'adobe.com':'#ed0000', 'etsy.com':'#d5641c', 'vanta.com':'#6356f6' };
  ${part(1572,1572)}
  ${part(1577,1577)}
  ${part(1585,1591)}
  ${part(1622,1636)}
  ${part(1641,1666)}
  ${part(1697,1699)}
  ${part(1849,1863)}
  ${part(1889,2017)
    .replace('if (col) moveJobRef', 'if (col && point.cancelled !== true) moveJobRef')
    .replace('finishDrag(point);\n    };\n\n    const cap', 'finishDrag({ ...point, cancelled: e.type === "touchcancel" });\n    };\n\n    const cap')
    .replace('kanbanSuppressNextClickRef.current = true;', 'kanbanSuppressNextClickRef.current = true; setTimeout(() => { kanbanSuppressNextClickRef.current = false; }, 0);')}
  // In the embedded view, reveal stages beyond the right and left edges.
  useEffect(() => {
    if (!dragJobId) return;
    const viewport = document.querySelector('.kanban-scroll-container');
    if (!viewport || viewport.scrollWidth <= viewport.clientWidth) return;
    let frame;
    function revealColumn() {
      const point = dragMouseRef.current;
      if (!point) return;
      const rect = viewport.getBoundingClientRect();
      if (point.y >= rect.top && point.y <= rect.bottom) {
        if (point.x < rect.left + 40) viewport.scrollLeft -= 7;
        if (point.x > rect.right - 40) viewport.scrollLeft += 7;
      }
      frame = requestAnimationFrame(revealColumn);
    }
    frame = requestAnimationFrame(revealColumn);
    return () => cancelAnimationFrame(frame);
  }, [dragJobId]);
  ${part(2250,2250)}
  ${part(2252,2260)}
  ${part(2280,2316)}
  ${part(2483,2522)}
    resetManualJobForm();
  };
  ${part(2537,2539)}
  ${part(2566,2721).replace('journalStageFilter, setJournalStageFilter] = useState("all")', 'journalStageFilter, setJournalStageFilter] = useState("rejected")')}
  const demoView = modal === 'job' && activeJob?.interviewDifficulty
    ? 'interview' : ({ kanban: 'board', table: 'table', journal: 'notes' })[boardViewMode];
  useEffect(() => {
    if (boardViewMode !== 'journal' || journalStageFilter !== 'rejected') return;
    const tabs = document.querySelector('.scout-journal-stage-tabs');
    if (tabs) tabs.scrollLeft = tabs.scrollWidth - tabs.clientWidth;
  }, [boardViewMode, journalStageFilter]);
  useEffect(() => {
    window.parent.postMessage({type: 'scout-view', view: demoView}, '*');
  }, [demoView]);
  useEffect(() => {
    function showExample(event) {
      if (event.source !== window.parent || event.data?.type !== 'scout-demo') return;
      setJobDetailMenuOpen(false);
      setRejectedNoteModal(null);
      if (event.data.view === 'interview') {
        const job = sampleJobs.find(j => j.interviewDifficulty);
        setJobs(prev => prev.some(j => j.id === job.id) ? prev : [job, ...prev]);
        openJob(job);
      } else if (event.data.view === 'board' || event.data.view === 'table') {
        setModal(null);
        setBoardViewMode(event.data.view === 'board' ? 'kanban' : 'table');
      } else if (event.data.view === 'notes') {
        setModal(null);
        setBoardViewMode('journal');
        setJournalSearch('');
        setJournalStageFilter('rejected');
        setJournalCompanyFilter('');
      }
    }
    window.addEventListener('message', showExample);
    return () => window.removeEventListener('message', showExample);
  }, []);
  useEffect(() => {
    const close = e => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (rejectedNoteModal) setRejectedNoteModal(null);
      else { setEditing(null); setJobDetailMenuOpen(false); setModal(null); resetManualJobForm(); }
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [rejectedNoteModal]);
  ${part(2735,2845)}
    .kanban-column { min-width: clamp(230px, calc((100vw - 88px) / 5), 300px) !important; width: clamp(230px, calc((100vw - 88px) / 5), 300px) !important; }
    [data-grip] {touch-action:none;user-select:none;-webkit-user-select:none}
    @media (max-width:640px) {
      .scout-header-left {display:flex;flex:1}
      .scout-header-left > div + div {display:none !important}
      .scout-header-left > div {gap:2px !important}
      .scout-header-left > div > div, .scout-header-left a > div, .scout-header-left span > div {font-size:17px !important}
      .scout-header-right {width:auto}
    }
  ${part(2846,2860)}
  ${part(2960,2971).replace('<a href="/"','<span').replace('</a>', '</span>')}
    <button type="button" style={css.btn("sec")} onClick={()=>location.reload()}>Reset</button>
  </div>
  ${part(3035,3697)
    .replace('onClick={() => setJournalStageFilter(id)}', 'aria-pressed={journalStageFilter === id} onClick={() => setJournalStageFilter(id)}')
    .replace('onTouchStart={(e) => {', 'onTouchStart={(e) => { if (!e.target.closest("[data-grip]")) return;')
    .replace(part(3283,3283), part(3283,3283).replace('<div style=', '<div data-grip="" style='))}
  ${part(3708,3741)}
  ${part(3752,3938)}
  ${part(4018,4020)}
  ${part(4040,4118)}
  ${part(4169,4170)}
    setModal(null);resetManualJobForm();
  ${part(4172,4179)}
    <p style={{fontSize:14, color:T.textSec,marginBottom:18}}>Use sample details. Changes stay in this demo.</p>
  ${part(4201,4261)}
  ${part(4345,4535)}
    {activeJob.interviewDifficulty && (
      <InterviewDifficultySection key={activeJob.id} job={activeJob} T={T} css={css}
        onUpdate={patch => setJobs(prev => prev.map(j => j.id === activeJob.id
          ? {...j, interviewDifficulty: {...j.interviewDifficulty, ...patch}} : j))}
      />
    )}
  ${part(4572,4771)}
  ${part(4793,4794)}
}
createRoot(document.getElementById('root')).render(<App />);
`.replace('dangerouslySetInnerHTML={{ __html: sanitizeHtml(activeJob.summary) }}', 'children={activeJob.summary}')
  .replace('if (movingToOffer)', 'if (movingToOffer && !matchMedia("(prefers-reduced-motion: reduce)").matches)')
  .replace('paddingBottom: 72', 'paddingBottom: 0');

const require = createRequire(resolve(app, 'package.json'));
const { rolldown } = await import(require.resolve('rolldown'));
const entry = resolve(app, 'src/PortfolioBoard.jsx');
const bundle = await rolldown({
  cwd: app, input: entry,
  plugins: [{ name: 'portfolio-demo', resolveId: id => id === entry ? entry : null, load: id => id === entry ? demo : null }],
  platform: 'browser',
  transform: { define: { 'process.env.NODE_ENV': '"production"' } },
});
const out = new URL('../assets/scout-demo/',import.meta.url);
const {output} = await bundle.generate({ format: 'iife', minify: true });
if (output.length !== 1 || /localStorage|sessionStorage|\/api\/|fetch\(|@vercel\/analytics/.test(output[0].code)) throw Error('Unexpected dependency in demo');
await writeFile(new URL('board.js',out), '/*! Scoutboard offline demo. See LICENSES.txt and tools/build-scout-demo.mjs */\n'+output[0].code);
const licenses = await Promise.all(['react','react-dom','scheduler','canvas-confetti'].map(async pkg=>pkg+'\n'+await readFile(resolve(app,'node_modules',pkg,'LICENSE'),'utf8')));
await writeFile(new URL('LICENSES.txt',out),licenses.join('\n\n'));
await bundle.close();
