import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const load=async file=>import('data:text/javascript;base64,'+Buffer.from(await readFile(new URL('../js/'+file,import.meta.url))).toString('base64'));
const {pageSlice}=await load('bookshelf-pager.js');
const {localDate,yearlyProgress,milestone,positiveTarget}=await load('bookshelf-goals-model.js');
const records=Array.from({length:2512},(_,i)=>i);
assert.equal(pageSlice(records,0,12).items.length,12);
assert.equal(pageSlice(records,300,12).page,209);
assert.deepEqual(pageSlice(records,209,12).items,[2508,2509,2510,2511]);
assert.equal(pageSlice([],5,12).start,0);
assert.equal(pageSlice(records,-2,12).page,0);
const entries=[
 {reading_status:'finished',finished_at:'2026-01-02',total_pages:320},
 {reading_status:'finished',finished_at:'2026-08-09',total_pages:null},
 {reading_status:'finished',finished_at:'2025-01-09',total_pages:80},
 {reading_status:'finished',finished_at:null,total_pages:90},
 {reading_status:'currently_reading',finished_at:'2026-01-01',total_pages:400}
];
assert.deepEqual(yearlyProgress(entries,[{session_date:'2026-05-02',minutes:20},{session_date:'2025-03-01',minutes:300}],2026),{books:2,pages:320,minutes:20,missingPageCounts:1,undatedFinished:1});
assert.equal(milestone(25,100),'25% milestone reached');assert.equal(milestone(50,100),'Halfway there!');assert.equal(milestone(120,100),'Goal achieved!');
assert.equal(positiveTarget('',100),null);assert.equal(positiveTarget('50',100),50);assert.throws(()=>positiveTarget('1.5',100));assert.throws(()=>positiveTarget('101',100));
assert.equal(localDate(new Date(2026,0,2)),'2026-01-02');
console.log('PASS: large collections, page boundaries, yearly finished books and pages, date boundaries, manual minutes, milestones, and goal validation.');
