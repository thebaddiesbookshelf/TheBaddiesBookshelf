export const YEAR=2027;
export const TRACKER='https://docs.google.com/spreadsheets/d/1r5xZY01pmaQMXvSua64w-z_DtbPiHPCnFhOrWrCC30g/edit?usp=sharing';
export const LETTERS=[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
export const TRACKS={
 recs:{name:'12 Recs From 12 Friends',size:12,description:'Read 12 books recommended by 12 different people.',symbol:'✉',art:0},
 'az-titles':{name:'A–Z · Titles',size:26,description:'Titles beginning with each letter; ignore leading A, An or The.',symbol:'𝒜𝓏',art:1},
 'az-authors':{name:'A–Z · Authors',size:26,description:'Authors whose first or last name starts with each letter.',symbol:'𝒜𝓏',art:1},
 tropes:{name:'Trope Trials',size:35,goal:3,description:'Complete all seven tropes in any three realms. Complete all five for the Grand Conquest.',symbol:'♕',art:2},
 rainbow:{name:'Read the Rainbow',size:20,description:'Read books with covers corresponding to these twenty colors.',symbol:'❀',art:3},
 borders:{name:'Between Borders',size:20,description:'Explore 20 different countries through a setting or an author from that country.',symbol:'⊙',art:4},
 '27-prompts':{name:"27 in ’27",size:27,description:'27 curated reading prompts. Prompts are published by HQ.',symbol:'27',art:5},
 zodiac:{name:'The Bookish Zodiac',size:12,description:'Read a book corresponding to each zodiac-inspired prompt.',symbol:'☾',art:6},
 owned:{name:'Read What You Own',size:15,description:'Finish at least 15 books you owned before January 1, 2027.',symbol:'▤',art:7},
 bucket:{name:'Bookish Bucket List',size:25,description:'Write 25 personal bookish goals and check them off as you achieve them.',symbol:'✓',art:8}
};
export const CARD_GROUPS=[
 ['recs'],['az-titles','az-authors'],['tropes'],['rainbow'],['borders'],['27-prompts'],['zodiac'],['owned'],['bucket']
];
export const COLORS=[
 ['Red','#d44855'],['Burgundy','#802d45',true],['Pink','#f59fc9'],['Coral','#f08c82'],['Orange','#fa9c42'],['Peach','#ffd0aa'],['Yellow','#fbd965'],['Gold','#dbb54d'],
 ['Green','#7ca466'],['Sage','#b6c5a2'],['Teal','#318d98',true],['Sky blue','#acd3ed'],['Dark blue','#364b88',true],['Purple','#9568c7'],['Lavender','#d5bced'],['Brown','#947457',true],
 ['Cream','#f6e5ce'],['White','#fff'],['Gray','#b5b7be'],['Black','#30303a',true]
];
export const REALMS=[
 ['The Realm of People',['Found Family','Morally Gray Character','Unreliable Narrator','Secret Identity','Redemption Arc','Unlikely Allies','Villain Origin Story']],
 ['The Realm of Tension',['Betrayal','Revenge Plot','Deadly Competition','Family Secrets','Race Against Time','Elaborate Heist','Cat & Mouse']],
 ['The Realm of Wonder',['Ancient Curse','Magical Bargain','Hidden World','Mythology-Inspired','Forbidden Powers','Immortality','Supernatural Beings']],
 ['The Realm of Heart',['Marriage of Convenience','He Falls First','Forbidden Romance','Forced Proximity','Second Chance','Enemies to Lovers','Mutual Pining']],
 ['The Realm of Vibe',['Dark Academia','Old Money','Gothic Atmosphere','Small Town','Vacation Setting','Cozy & Comforting','Big City Living']]
];
export const ZODIAC=[
 ['♈ Aries',"I Support Women's Wrongs",'Read a book featuring a morally gray female character.'],
 ['♉ Taurus','Expensive Taste','Read a book featuring old money, extravagance, royalty or wealthy characters.'],
 ['♊ Gemini','Trust No One','Read a book featuring deception, unreliable characters or unexpected twists.'],
 ['♋ Cancer','Emotional Damage','Read a book that makes you cry, breaks your heart or leaves you emotionally attached.'],
 ['♌ Leo','The World Revolves Around Me','Read a book featuring celebrity culture, scandal, fame or obsession.'],
 ['♍ Virgo','It Was All Calculated','Read a book featuring a heist, revenge plot, mystery or mastermind.'],
 ['♎ Libra','Why Choose?','Read a book featuring a love triangle, multiple love interests or an impossible decision.'],
 ['♏ Scorpio','A Little Unhinged','Read a book featuring forbidden desires, dangerous obsessions, dark secrets or taboo themes.'],
 ['♐ Sagittarius','Plot? What Plot?','Read a book featuring chaotic adventures, spontaneous trips, wild escapades or unpredictable events.'],
 ['♑ Capricorn','The Price of Power','Read a book featuring ruthless ambition, powerful families, political intrigue or a struggle for the throne.'],
 ['♒ Aquarius','What Did I Just Read?','Read a book with a bizarre premise or unconventional storytelling.'],
 ['♓ Pisces','Delusional & Devoted','Read a book featuring soulmates, star-crossed lovers, reincarnation or transcendent love.']
];
export const BINGO=[
 ['A new-to-you author',true],['Make a new recipe',false],['A book with gold on the cover',true],['Share your new year’s resolution',false],['A debut novel',true],
 ['Read with ur favourite snack',false],['A book featuring a celebration/party',true],['Post a book review',false],['A book recommended by a friend',true],['New Year Clean Up',false],
 ['A book featuring a journey or adventure',true],['Set up a cosy reading space',false],['FREE SPACE',false],['A book with a one-word title',true],['Make a 2027 Vision Board/Moodboard',false],
 ['Recommend a book to a friend',false],['A book about new beginnings/starting over',true],['Read for 30 minutes straight',false],['Watch a book-to-film adaptation',false],["A book you've owned for over a year",true],
 ['Do a good deed/lend a helping hand',false],['A book where one of the main characters is an author',true],['Share a 2027 TBR',false],['Read with a comforting drink',false],['Learn something new about a fellow baddie',false]
];
export function slots(track,config={}){
 const t=TRACKS[track];if(!t)return [];
 return Array.from({length:t.size},(_,i)=>{
   if(track.startsWith('az-'))return {slot:i+1,label:LETTERS[i]};
   if(track==='rainbow')return {slot:i+1,label:COLORS[i][0],color:COLORS[i][1],dark:COLORS[i][2]};
   if(track==='tropes')return {slot:i+1,label:REALMS[Math.floor(i/7)][1][i%7],realm:REALMS[Math.floor(i/7)][0]};
   if(track==='zodiac')return {slot:i+1,label:ZODIAC[i][0]+' · '+ZODIAC[i][1],description:ZODIAC[i][2]};
   if(track==='27-prompts')return {slot:i+1,label:config[i+1]?.label||'Prompt '+(i+1),pending:!config[i+1]?.published||!config[i+1]?.label};
   return {slot:i+1,label:({recs:'Letter ',borders:'Destination ',owned:'Shelf slot ',bucket:'Goal '})[track]+(i+1)};
 });
}
export function titleLetter(title){return String(title||'').trim().replace(/^[^\p{L}\p{N}]+/u,'').replace(/^(a|an|the)\s+/i,'').charAt(0).toUpperCase()}
export function authorMatches(author,letter){const words=String(author||'').trim().split(/\s+/);return [words[0],words.at(-1)].some(x=>x?.charAt(0).toUpperCase()===letter)}
export function progress(track,entries,config={}){const ss=slots(track,config);const valid=ss.filter(s=>!s.pending&&entries.some(e=>e.slot===s.slot&&e.done));if(track==='tropes'){const realms=REALMS.map((r,i)=>valid.filter(s=>Math.floor((s.slot-1)/7)===i).length);return {done:realms.filter(n=>n===7).length,total:3,extended:realms.filter(n=>n===7).length===5,realms,filled:valid.length}}return {done:valid.length,total:ss.length}}
export function isEligibleDate(value,today='2027-12-31'){return /^2027-\d{2}-\d{2}$/.test(value)&&value<=today&&Number.isFinite(Date.parse(value))}
// Original decorative symbols, with compact colors shared across all challenge views.
export const ACTIVITIES={
 bingo:['⊞','rose'],alphabet:['𝒜𝓏','violet'],chain:['♕','gold'],dream:['♡','pink'],
 league:['✦','blue'],bookstore:['▤','peach'],other:['✧','rose'],
 recs:['✉','pink'],'az-titles':['𝒜𝓏','violet'],'az-authors':['𝒜𝓏','violet'],
 tropes:['♕','gold'],rainbow:['❀','rainbow'],borders:['⊙','blue'],
 '27-prompts':['27','rose'],zodiac:['☾','violet'],owned:['▤','mint'],bucket:['✓','peach']
};
export function activityIcon(key='other'){
 const [symbol,tone]=ACTIVITIES[key]||['✧','rose'];
 const e=document.createElement('span');
 e.className='portal-art symbol-art tone-'+tone;e.setAttribute('aria-hidden','true');
 e.textContent=symbol;return e;
}
