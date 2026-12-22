const $=s=>document.querySelector(s), app=$('#app');const storage={get(k){try{return JSON.parse(localStorage.getItem('lg-'+k))}catch{return null}},set(k,v){localStorage.setItem('lg-'+k,JSON.stringify(v))}};
const sites={murdoku:'https://murdoku.com/',nyt:'https://www.nytimes.com/crosswords',murdle:'https://murdle.com/','little-daily':'https://thelittledaily.com/'};
// the homepage contents: [section, [[id, name]]]
const collection=[
 ['games',[['sudoku','sudoku'],['minesweeper','minesweeper'],['solitaire','solitaire'],['fruitmerge','fruitmerge'],['dominoes','dominoes'],['catnap','cat nap'],['2048','2048'],['tumble','tumble'],['murdoku','murdoku'],['nyt','nyt games'],['murdle','murdle'],['little-daily','the little daily']]]
];
const names=Object.fromEntries(collection.flatMap(([,items])=>items.map(([id,n])=>[id,n])));
const sectionOf=Object.fromEntries(collection.flatMap(([sec,items])=>items.map(([id])=>[id,sec])));
function go(page='home'){history.replaceState(null,'','#'+page);render(page)}
function render(page=(location.hash.slice(1).split('?')[0]||'home')){
 document.body.classList.remove('home-page');
 if(page==='home')home();
 else if(page==='sudoku')drawSudoku();
 else if(page==='solitaire')drawSolitaire();
 else if(page==='minesweeper')drawMinesweeper();
 else if(page==='fruitmerge')drawFruitmerge();
 else if(page==='dominoes')drawDominoes();
 else if(page==='catnap')drawCatNap();
 else if(page==='2048')drawTwenty48();
 else if(page==='tumble')drawTumble();
 else if(page==='account')drawAccount();
 else if(sites[page])external(page);
 else home();
 scrollTo({top:0,behavior:'instant'});
}
// how much of the top of the screen the clock covers (home-screen version on iPhone and iPad; 0 in a browser tab)
function qtSafeTop(){return parseFloat(getComputedStyle(document.body).paddingTop)||0}
// the same masthead heads the contents page and every activity page
function masthead(tag='p'){return `<header class="masthead"><${tag} class="mast-title"><a href="#home" class="mast-link">ani’s quiet time</a></${tag}></header>`}
// one account for the whole site: "sign in", or your name, on every page (nothing until accounts are set up)
function accountLink(before=''){return QtAccount.ready?`${before}<a class="account-link" href="#account">${QtAccount.name()||'sign in'}</a>`:''}
// the contents page's masthead: the title is just the nameplate (no link), with today's date above it, newspaper style
function homeMasthead(){const today=new Date().toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric',year:'numeric'}).toLowerCase();return `<p class="mast-date"><time datetime="${new Date().toISOString().slice(0,10)}">${today}</time>${accountLink(' · ')}</p><header class="masthead"><h1 class="mast-title">ani’s quiet time</h1></header>`}
function home(){
 document.body.classList.add('home-page');
 // a contents page: section headings, then each activity with a dotted leader to its number
 let n=0;
 const entry=(id,name)=>{n++;const inner=`<span class="toc-name">${name}</span><span class="toc-leader" aria-hidden="true"></span><span class="toc-num" aria-hidden="true">${n}</span>`;return `<li>${sites[id]?`<a class="toc-entry" href="${sites[id]}" target="_blank" rel="noopener noreferrer">${inner}</a>`:`<button class="toc-entry" data-page="${id}" type="button">${inner}</button>`}</li>`};
 app.innerHTML=`<div class="contents">${homeMasthead()}<div id="qtInvites"></div>${collection.map(([heading,items])=>`<section class="toc-section"><h2 class="toc-heading">${heading}</h2><ol class="toc-list">${items.map(([id,name])=>entry(id,name)).join('')}</ol></section>`).join('')}</div>`;
 app.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>go(b.dataset.page));
 QtInvites.draw('home',names);
}
// an activity page: masthead, a small contents link with the section name, the title, then the
// activity itself on its dark-green surface (pages that bring their own paper pass no title)
function layout(title,subtitle,content){
 const page=location.hash.slice(1).split('?')[0];
 app.innerHTML=`<article class="page${title?'':' page-plain'}">${masthead()}<nav class="page-nav"><button class="back" id="back" type="button">← contents</button><span><span class="page-section">${sectionOf[page]||''}</span>${page==='account'?'':accountLink(sectionOf[page]?' · ':'')}</span></nav>${title?`<h1 class="page-title">${title.toLowerCase()}</h1>`:''}<section class="view"><div id="qtInvites"></div>${content}</section></article>`;
 $('#back').onclick=()=>go('home');
 QtInvites.draw(page,names);
}
// the app's own "start over?" dialog. The browser's confirm() popup is blocked in some places (an
// installed home-screen app, embedded browsers), where it silently answers "no"
function qtConfirm(title,text,yes,onYes,onNo,no='keep playing'){document.querySelector('.qt-modal')?.remove();const mask=document.createElement('div');mask.className='qt-modal';mask.innerHTML=`<div class="qt-dialog" role="dialog" aria-modal="true" aria-label="${title}"><h2>${title}</h2>${text?`<p>${text}</p>`:''}<div class="controls"><button class="pill" type="button" data-no>${no}</button><button class="primary" type="button" data-yes>${yes}</button></div></div>`;document.body.append(mask);const close=ok=>{mask.remove();if(ok)onYes();else if(onNo)onNo()};mask.querySelector('[data-no]').onclick=()=>close(false);mask.querySelector('[data-yes]').onclick=()=>close(true);mask.addEventListener('click',e=>{if(e.target===mask)close(false)});mask.querySelector('[data-no]').focus()}
function external(page){
 layout(names[page],'',`<div class="external-single"><a class="primary external-link" href="${sites[page]}" target="_blank" rel="noopener noreferrer">open ${names[page]}</a></div>`);
}
// Sudoku: generate a valid completed grid by permutations of a pattern and remove clues while preserving unique solution.
let sdk=null;const shuffle=(a,rand=Math.random)=>{a=[...a];for(let i=a.length-1;i>0;i--){let j=Math.floor(rand()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
function sudokuFull(rand){let pattern=(r,c)=>(r*3+Math.floor(r/3)+c)%9;let group=()=>shuffle([0,1,2],rand);let rows=shuffle([0,1,2],rand).flatMap(g=>group().map(r=>g*3+r)),cols=shuffle([0,1,2],rand).flatMap(g=>group().map(c=>g*3+c)),nums=shuffle([1,2,3,4,5,6,7,8,9],rand);return rows.flatMap(r=>cols.map(c=>nums[pattern(r,c)]))}
function candidates(board,i){let used=new Set;let r=Math.floor(i/9),c=i%9;for(let n=0;n<9;n++){used.add(board[r*9+n]);used.add(board[n*9+c]);used.add(board[(Math.floor(r/3)*3+Math.floor(n/3))*9+Math.floor(c/3)*3+n%3])}return [1,2,3,4,5,6,7,8,9].filter(v=>!used.has(v))}
function countSolutions(board,limit=2){let choice=-1,opts=null;for(let i=0;i<81;i++)if(!board[i]){let o=candidates(board,i);if(!o.length)return 0;if(!opts||o.length<opts.length){opts=o;choice=i;if(o.length===1)break}}if(choice===-1)return 1;let count=0;for(let v of opts){board[choice]=v;count+=countSolutions(board,limit);if(count>=limit)break}board[choice]=0;return count}
function makeSudoku(level,rand){let full=sudokuFull(rand),puzzle=[...full],target={easy:40,medium:32,hard:27}[level],order=shuffle([...Array(81).keys()],rand);for(let i of order){if(puzzle.filter(Boolean).length<=target)break;let old=puzzle[i];puzzle[i]=0;if(countSolutions([...puzzle])!==1)puzzle[i]=old}return {full,puzzle}}
const sudokuGame=({full,puzzle},level)=>({full,puzzle,values:[...puzzle],notes:{},selected:0,noteMode:false,level,mistakes:false,message:''});
function newSudoku(level='easy'){sdk=sudokuGame(makeSudoku(level),level);saveSudoku()}
// today's puzzle and rounds with friends (together.js): the same page, with its game kept there instead
const SDK=QtTogether.create({id:'sudoku',levels:{easy:'gentle',medium:'thoughtful',hard:'a challenge'},draw:()=>drawSudoku(),
 build:(level,seed)=>makeSudoku(level,QtTogether.rng('sudoku '+level+' '+seed)),begin:(data,level)=>sudokuGame(data,level),
 about:p=>`${{easy:'gentle',medium:'thoughtful',hard:'a challenge'}[p.level]}. everyone gets this same grid.`,rules:'your clock runs from start until the last number is right.',
 hintText:'hints and checks are counted next to your time.',doneTitle:()=>'lovely work.'});
const sdkOver=()=>!!SDK.view()?.game?.solved;
function saveSudoku(){if(SDK.view())SDK.save();else storage.set('sudoku',sdk)}
// colorku: the same puzzle with nine colours in place of the digits (a display switch; the puzzle underneath is unchanged)
// a soft pastel rainbow, in order: red, orange, yellow, dark & light green, dark & light blue, dark & light purple
const SDK_COLORS=['','#e58f8a','#f1b27c','#f0d67a','#78a982','#b6d99c','#6f8fca','#a9cfea','#8f76b8','#d0b9e8'];
const SDK_COLOR_NAMES=['','red','orange','yellow','dark green','light green','dark blue','light blue','dark purple','light purple'];
const sdkColorMode=()=>!!storage.get('sudoku-colors');
const sdkName=n=>sdkColorMode()?SDK_COLOR_NAMES[n]:String(n);
function sdkMark(n){return sdkColorMode()?`<span class="cdot" style="--c:${SDK_COLORS[n]}"></span>`:String(n)}
function sdkNotes(notes){const ks=Object.keys(notes).sort();return sdkColorMode()?`<span class="cnotes">${[1,2,3,4,5,6,7,8,9].map(k=>`<i style="--c:${notes[k]?SDK_COLORS[k]:'transparent'}"></i>`).join('')}</span>`:`<span class="notes">${ks.join(' ')}</span>`}
function drawSudoku(){const v=SDK.route();if(v&&!SDK.playing(v)){sdk=null;return SDK.waiting('sudoku')}sdk=v?v.game.play:storage.get('sudoku')||null;if(!sdk)newSudoku();sdk.noteMode=false;layout('sudoku','',`<div class="sdk-bar">${v?SDK.pickLevel(v)+SDK.timer(v):'<select id="level" class="pill" aria-label="difficulty"><option value="easy">gentle</option><option value="medium">thoughtful</option><option value="hard">a challenge</option></select>'}<button class="pill${sdkColorMode()?' active':''}" id="colorMode" aria-pressed="${sdkColorMode()}">colors: ${sdkColorMode()?'on':'off'}</button><button class="pill" id="hint">hint</button><button class="pill" id="check">check</button>${v?'':'<button class="pill" id="new">new puzzle</button>'}${SDK.ways(v)}</div><div class="sudoku-wrap"><div class="sudoku-board" id="board" role="grid" aria-label="sudoku grid"></div><div class="side"><div class="numgrid${sdkColorMode()?' color-pad':''}" id="numbers">${[1,2,3,4,5,6,7,8,9].map(n=>`<button data-n="${n}" aria-label="${sdkName(n)}">${sdkMark(n)}</button>`).join('')}</div><p class="feedback" id="feedback" aria-live="polite"></p></div></div>${SDK.doneBox(v)}`);if(!v){$('#level').value=sdk.level;$('#level').onchange=e=>{const v=e.target.value,go=()=>{newSudoku(v);drawSudoku()};const progress=sdk.values.some((x,i)=>x&&!sdk.puzzle[i])&&!sdk.values.every((x,i)=>x===sdk.full[i]);if(progress)qtConfirm('start a new puzzle?','your entries in this one will be cleared.','new puzzle',go,()=>{e.target.value=sdk.level});else go()};$('#new').onclick=()=>{newSudoku(sdk.level);drawSudoku()}}$('#colorMode').onclick=()=>{storage.set('sudoku-colors',!sdkColorMode());SDK.redraw()};$('#numbers').onclick=e=>{const b=e.target.closest('[data-n]');if(b)placeNumber(+b.dataset.n)};$('#hint').onclick=()=>{let i=sdk.selected;if(sdkOver())return;const give=()=>{sdk.values[i]=sdk.full[i];delete sdk.notes[i];sdk.message='a little nudge in the right direction.';saveSudoku();updateSudoku()};if(sdk.puzzle[i]){sdk.message='that number is already given.';saveSudoku();updateSudoku()}else if(!v)give();else if(sdk.values[i]!==sdk.full[i])SDK.askHint('hint '+i+' '+sdk.values.join(''),give)};$('#check').onclick=()=>{if(sdkOver())return;const show=()=>{sdk.mistakes=true;sdk.message=sdk.values.every((v,i)=>v===sdk.full[i])?'the puzzle is complete!':'incorrect entries are shown in rose.';saveSudoku();updateSudoku()};if(v)SDK.askHint('check '+sdk.values.join(''),show,'check for mistakes?','check');else show()};SDK.wire(()=>sdk.level);updateSudoku();requestAnimationFrame(()=>requestAnimationFrame(()=>{const v=document.querySelector('.page .view');if(v)scrollTo({top:v.getBoundingClientRect().top+scrollY-8-qtSafeTop(),behavior:'instant'})}))}
function updateSudoku(){let board=$('#board');if(!board||!sdk)return;if(SDK.view()&&!sdkOver()&&sdk.values.every((x,i)=>x===sdk.full[i])){sdk.message='';SDK.finish()}const same=sdk.values[sdk.selected];/* every cell showing the selected cell's number (or colour) is lit like its row and column */board.innerHTML=sdk.values.map((n,i)=>{let row=Math.floor(i/9),col=i%9,sel=Math.floor(sdk.selected/9),scol=sdk.selected%9,peer=row===sel||col===scol||(Math.floor(row/3)===Math.floor(sel/3)&&Math.floor(col/3)===Math.floor(scol/3));let cls=[sdk.puzzle[i]?'given':'',i===sdk.selected?'selected':peer||(same&&n===same)?'peer':'',sdk.mistakes&&n&&n!==sdk.full[i]?'error':''].join(' ');return `<button class="cell ${cls}" role="gridcell" aria-label="row ${row+1} column ${col+1} ${n?sdkName(n):'blank'}" data-i="${i}">${n?sdkMark(n):(sdk.notes[i]?sdkNotes(sdk.notes[i]):'')}</button>`}).join('');board.onclick=e=>{let b=e.target.closest('[data-i]');if(b){sdk.selected=+b.dataset.i;saveSudoku();updateSudoku()}};$('#feedback').textContent=sdk.message||''}
function placeNumber(n){let i=sdk.selected;if(sdk.puzzle[i]||sdkOver())return;if(n&&!sdk.noteMode&&sdk.values[i]===n)n=0;if(sdk.noteMode&&n){sdk.notes[i]??={};sdk.notes[i][n]?delete sdk.notes[i][n]:sdk.notes[i][n]=true}else{sdk.values[i]=n;delete sdk.notes[i]}sdk.mistakes=false;sdk.message=sdk.values.every((v,i)=>v===sdk.full[i])?'lovely work — you finished the puzzle!':'';saveSudoku();updateSudoku()}
document.addEventListener('keydown',e=>{if(!$('#board')||!sdk)return;if(/^[1-9]$/.test(e.key)){placeNumber(+e.key);return}if(e.key==='Backspace'||e.key==='Delete'){placeNumber(0);return}let dir={ArrowLeft:-1,ArrowRight:1,ArrowUp:-9,ArrowDown:9}[e.key];if(dir){e.preventDefault();let n=sdk.selected+dir;if(n>=0&&n<81){sdk.selected=n;saveSudoku();updateSudoku()}}});
// Klondike Solitaire: five difficulty levels (draw one or three, limited passes, open empty columns), click to select movable tableau runs, waste cards and foundations.
let sol=null;const suits=['♠','♥','♣','♦'];const red=s=>s==='♥'||s==='♦';const color=c=>red(c.suit)?'red':'black';function deck(){return suits.flatMap(suit=>Array.from({length:13},(_,i)=>({suit,rank:i+1,up:false,id:suit+(i+1)})))}
const SOL_LEVELS={
 breezy:{title:'breezy · draw 1, any card fills a space',draw:1,passes:Infinity,anyEmpty:true,undo:true},
 gentle:{title:'gentle · draw 1',draw:1,passes:Infinity,anyEmpty:false,undo:true},
 thoughtful:{title:'thoughtful · draw 3',draw:3,passes:Infinity,anyEmpty:false,undo:true},
 tricky:{title:'tricky · draw 3, three passes',draw:3,passes:3,anyEmpty:false,undo:true},
 challenging:{title:'a challenge · draw 3, one pass, no undo',draw:3,passes:1,anyEmpty:false,undo:false}};
const solLevel=()=>SOL_LEVELS[sol?.level]||SOL_LEVELS.gentle;
function dealSol(d,level){let cols=Array.from({length:7},()=>[]);for(let i=0;i<7;i++)for(let j=0;j<=i;j++){let c=d.pop();c.up=j===i;cols[i].push(c)}return {cols,stock:d,waste:[],found:[[],[],[],[]],selected:null,moves:0,message:'',level,pass:1}}
function newSol(level=sol?.level){level=SOL_LEVELS[level]?level:'gentle';solUndo.set(null);sol=dealSol(shuffle(deck()),level);saveSol()}
// today's deal and rounds with friends (together.js). Every one of these deals can be won: they come from
// solitaire-deals.js, and a round renames the suits of one of them, which plays the same but looks new.
// A seed is "shuffle.renaming"
const solDeck=seed=>{const [s,k]=seed.split('.').map(Number),d=deck();return SolDeals.pack(s,k).map(i=>d[i])};
const SOL=QtTogether.create({id:'solitaire',noun:'deal',levels:Object.fromEntries(Object.entries(SOL_LEVELS).map(([id,l])=>[id,l.title])),draw:()=>drawSolitaire(),
 dailySeed:(level,i)=>{const l=SolDeals.seeds[level];return l[((i%l.length)+l.length)%l.length]+'.0'},
 newSeed:level=>{const l=SolDeals.seeds[level];return l[Math.floor(Math.random()*l.length)]+'.'+(1+Math.floor(Math.random()*(SolDeals.VARIANTS-1)))},
 seedOk:(level,seed)=>{const m=/^(\d+)\.([0-7])$/.exec(seed);return !!m&&SolDeals.seeds[level].includes(+m[1])},
 build:(level,seed)=>({seed}),begin:(data,level)=>dealSol(solDeck(data.seed),level),
 about:p=>`${SOL_LEVELS[p.level].title}. everyone gets these same cards, and the deal can be won.`,rules:'your clock runs from start until every card is home.',
 doneTitle:g=>g.lost?'put away for today.':'you won! a lovely little victory.',lostText:'gave up'});
const solOver=()=>!!SOL.view()?.game?.solved;
// the one step that can be undone
const solUndo={get:()=>SOL.view()?SOL.view().game.undo||null:storage.get('sol-undo'),set:x=>{const v=SOL.view();if(!v)storage.set('sol-undo',x);else if(v.game){v.game.undo=x;SOL.save()}}};
function saveSol(){const v=SOL.view();if(v){v.game.play=sol;SOL.save()}else storage.set('solitaire',sol)}
function cardLabel(c){return 'a23456789jqk'[c.rank-1]||'10'}function rankText(r){return r===1?'A':r===11?'J':r===12?'Q':r===13?'K':String(r)}
// card faces: classic pip layouts for numbers, a small framed figure for jacks, queens and kings
const pipLayouts={1:[[50,70]],2:[[50,34],[50,106]],3:[[50,34],[50,70],[50,106]],4:[[37,34],[63,34],[37,106],[63,106]],5:[[37,34],[63,34],[50,70],[37,106],[63,106]],6:[[37,34],[63,34],[37,70],[63,70],[37,106],[63,106]],7:[[37,34],[63,34],[50,52],[37,70],[63,70],[37,106],[63,106]],8:[[37,34],[63,34],[50,52],[37,70],[63,70],[50,88],[37,106],[63,106]],9:[[37,34],[63,34],[37,58],[63,58],[50,70],[37,82],[63,82],[37,106],[63,106]],10:[[37,34],[63,34],[50,47],[37,58],[63,58],[37,82],[63,82],[50,93],[37,106],[63,106]]};
const courtHats={11:'<path d="M37 47q13-15 26 0z" fill="currentColor"/><path d="M60 40q9-9 13 1" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>',12:'<path d="M39 46l3-8 4 5 4-7 4 7 4-5 3 8z" fill="#d8b46a"/><circle cx="50" cy="38" r="2" fill="currentColor"/>',13:'<path d="M37 47l1-13 6 6 6-9 6 9 6-6 1 13z" fill="#d8b46a"/>'};
function cardFace(c){
 if(c.rank>10)return `<svg class="face-art" viewBox="0 0 100 140" aria-hidden="true"><rect x="25" y="22" width="50" height="96" rx="6" fill="currentColor" fill-opacity=".08" stroke="currentColor" stroke-opacity=".45"/><path d="M30 118v-18q0-19 20-21q20 2 20 21v18z" fill="currentColor"/><path d="M42 80l8 12 8-12" fill="none" stroke="#f7efdc" stroke-width="2.5"/><circle cx="50" cy="60" r="12" fill="#f1dcc4"/><path d="M38 58q1-12 12-12t12 12q-5-6-12-6t-12 6z" fill="#6b4f3c"/>${courtHats[c.rank]}<text x="50" y="112" font-size="13" text-anchor="middle" fill="#f7efdc">${c.suit}</text></svg>`;
 const big=c.rank===1;
 return `<svg class="face-art" viewBox="0 0 100 140" aria-hidden="true">${pipLayouts[c.rank].map(([x,y])=>`<text x="${x}" y="${y}" font-size="${big?46:20}" text-anchor="middle" dominant-baseline="central" fill="currentColor"${y>70?` transform="rotate(180 ${x} ${y})"`:''}>${c.suit}</text>`).join('')}</svg>`;
}
function cardHTML(c,loc,index=0,offset=0){if(!c)return '';return `<div class="card ${c.up?(red(c.suit)?'red':''):'down'} ${sol.selected&&sol.selected.loc===loc&&index>=sol.selected.index?'picked':''}" data-loc="${loc}" data-index="${index}" style="top:${offset}px" aria-label="${c.up?rankText(c.rank)+' of '+c.suit:'face down'}">${c.up?`<span class="idx tl">${rankText(c.rank)}<span>${c.suit}</span></span>${cardFace(c)}<span class="idx br">${rankText(c.rank)}<span>${c.suit}</span></span>`:''}</div>`}
function drawSolitaire(){const v=SOL.route();if(v&&!SOL.playing(v))return SOL.waiting('solitaire');sol=v?v.game.play:storage.get('solitaire');if(!sol)newSol();sol.level=SOL_LEVELS[sol.level]?sol.level:'gentle';sol.pass??=1;layout('solitaire','',`<div class="sol-bar">${v?SOL.pickLevel(v)+SOL.timer(v):`<select class="pill" id="solLevel" aria-label="difficulty">${Object.entries(SOL_LEVELS).map(([id,l])=>`<option value="${id}">${l.title}</option>`).join('')}</select>`}<button class="pill" id="undoSol">undo move</button><span class="sol-tally" id="moveCount"></span>${v?'<button class="pill" id="solAgain">deal again</button><button class="pill" id="solStop">give up</button>':'<button class="pill" id="newSol">new game</button>'}${SOL.ways(v)}</div><section class="sol-wrap"><div class="sol-top"><div class="sol-slot"><div class="sol-pile" id="stock" aria-label="stock"></div><div class="sol-pile" id="waste" data-drop="waste"></div></div><div class="sol-slot" id="foundations"></div></div><div class="sol-table" id="columns"></div><div class="sol-info" id="solInfo" aria-live="polite"></div></section>${SOL.doneBox(v)}`);$('.sol-wrap').onpointerdown=solDragStart;$('.sol-wrap').addEventListener('click',e=>{if(solJustDragged){e.stopPropagation();solJustDragged=false}},true);if(v){$('#solAgain').onclick=()=>{if(!solOver())qtConfirm('start this deal over?','the cards go back to how they were dealt. your clock keeps running.','deal again',()=>{if(solOver())return;rememberSol();const keep=sol.level;sol=dealSol(solDeck(v.game.seed),keep);saveSol();updateSol()})};$('#solStop').onclick=()=>{if(!solOver())qtConfirm('give up on this deal?','your friends will see that you did, and you’ll see their times.','give up',()=>{if(solOver())return;sol.selected=null;sol.message='';SOL.finish({lost:true});updateSol()})}}else{$('#solLevel').value=sol.level;$('#solLevel').onchange=e=>{const v=e.target.value,go=()=>{newSol(v);updateSol()};if(sol.moves>0)qtConfirm('start a new game?','this deal will be put away.','new game',go,()=>{e.target.value=sol.level});else go()};$('#newSol').onclick=()=>{const go=()=>{newSol();updateSol()};if(sol.moves>0)qtConfirm('start a new game?','this deal will be put away.','new game',go);else go()}}$('#undoSol').onclick=()=>{if(!solLevel().undo||solOver())return;const prev=solUndo.get();if(prev){sol=prev;saveSol();updateSol();solUndo.set(null)}};SOL.wire(()=>sol.level);updateSol()}
function updateSol(){if(!$('#columns'))return;if(SOL.view()&&!solOver()&&sol.found.every(f=>f.length===13)){sol.message='';SOL.finish()}document.querySelector('.sol-wrap').inert=solOver();const lv=solLevel(),canRecycle=sol.pass<lv.passes;$('#stock').innerHTML=sol.stock.length?`<div class="card down"></div>`:sol.waste.length&&canRecycle?'<span class="empty">↻</span>':'';const fan=sol.waste.slice(-lv.draw),w0=sol.waste.length-fan.length;$('#waste').innerHTML=fan.map((c,k)=>k===fan.length-1?cardHTML(c,'waste',w0+k).replace('style="','style="left:'+k*22+'%;'):cardHTML(c,'',w0+k).replace('style="','style="left:'+k*22+'%;')).join('');$('#undoSol').hidden=!lv.undo;$('#foundations').innerHTML=sol.found.map((f,i)=>`<div class="sol-pile" data-drop="f${i}">${f.length?cardHTML(f.at(-1),'f'+i,f.length-1):`<span class="empty">A</span>`}</div>`).join('');$('#columns').innerHTML=sol.cols.map((col,i)=>`<div class="sol-col" data-drop="t${i}">${col.map((c,j)=>cardHTML(c,'t'+i,j,j*25)).join('')}</div>`).join('');$('#moveCount').textContent=sol.moves+' moves'+(lv.passes<Infinity?' · pass '+Math.min(sol.pass,lv.passes)+' of '+lv.passes:'');$('#solInfo').textContent=sol.message;$('#stock').onclick=()=>{if(!sol.stock.length&&!sol.waste.length)return;if(!sol.stock.length&&!canRecycle){sol.message='no passes left through the stock — keep going with what is on the table.';saveSol();updateSol();return}rememberSol();if(sol.stock.length){for(let k=0;k<lv.draw&&sol.stock.length;k++){let c=sol.stock.pop();c.up=true;sol.waste.push(c)}}else{sol.stock=sol.waste.reverse().map(c=>({...c,up:false}));sol.waste=[];sol.pass++}sol.message='';sol.selected=null;sol.moves++;saveSol();updateSol()};$('#waste').onclick=e=>selectSol('waste',sol.waste.length-1);$('#foundations').onclick=e=>{let p=e.target.closest('[data-drop]');if(p)clickSol(p.dataset.drop)};$('#columns').onclick=e=>{let c=e.target.closest('.card'),p=e.target.closest('[data-drop]');if(!p)return;if(sol.selected){clickSol(p.dataset.drop);return}if(c)selectSol(p.dataset.drop,+c.dataset.index);else clickSol(p.dataset.drop)}}
function selectSol(loc,index){let cards=getPile(loc);if(!cards||!cards[index]?.up)return;sol.selected={loc,index};sol.message='';saveSol();updateSol()}
function getPile(loc){return loc==='waste'?sol.waste:loc[0]==='t'?sol.cols[+loc.slice(1)]:loc[0]==='f'?sol.found[+loc.slice(1)]:null}
function rememberSol(){if(solLevel().undo)solUndo.set(structuredClone(sol))}
// drag and drop: pick up a face-up card (and everything on top of it), drop it on any pile; clicking still works too.
let solDrag=null,solJustDragged=false;
// what is being dragged (here and in dominoes) lives in a layer laid over the page itself, and starts exactly on the piece it
// was picked up from (mouse) or centred under the finger (touch), then moves by as much as the pointer moves.
function qtDragLayer(){const el=document.createElement('div'),d=document.documentElement;el.className='drag-layer';el.style.width=d.clientWidth+'px';el.style.height=Math.max(d.scrollHeight,d.clientHeight)+'px';document.body.append(el);return el}
function solDragStart(e){if(e.button>0||!e.isPrimary)return;solDrag?.layer?.remove();const card=e.target.closest('.card');if(!card||card.classList.contains('down')||!card.dataset.loc)return;solDrag={loc:card.dataset.loc,index:+card.dataset.index,x:e.clientX,y:e.clientY,px:e.pageX,py:e.pageY,touch:e.pointerType!=='mouse',ghost:null}}
document.addEventListener('pointermove',e=>{
 if(!solDrag||!e.isPrimary)return;
 if(!solDrag.ghost){
   if(Math.hypot(e.clientX-solDrag.x,e.clientY-solDrag.y)<6)return;
   const cards=[...document.querySelectorAll(`.card[data-loc="${solDrag.loc}"]`)].filter(c=>+c.dataset.index>=solDrag.index);if(!cards.length){solDrag=null;return}
   const first=cards[0].getBoundingClientRect(),ghost=document.createElement('div');ghost.className='sol-ghost';ghost.style.width=first.width+'px';
   cards.forEach(c=>{const r=c.getBoundingClientRect(),copy=c.cloneNode(true);copy.style.top=(r.top-first.top)+'px';copy.classList.remove('picked');ghost.append(copy);c.classList.add('lifted')});
   const layer=qtDragLayer(),at=layer.getBoundingClientRect();layer.append(ghost);const t=solDrag.touch;ghost.style.left=((t?solDrag.x-first.width/2:first.left)-at.left)+'px';ghost.style.top=((t?solDrag.y-first.height/2:first.top)-at.top)+'px';solDrag.ghost=ghost;solDrag.layer=layer;
 }
 e.preventDefault();solDrag.ghost.style.transform=`translate(${e.pageX-solDrag.px}px,${e.pageY-solDrag.py}px)`;
});
document.addEventListener('pointerup',e=>{
 if(!solDrag||!e.isPrimary)return;const drag=solDrag;solDrag=null;
 if(!drag.ghost&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<6)return;
 const held=drag.ghost?.querySelector('.card').getBoundingClientRect();
 drag.layer?.remove();solJustDragged=true;setTimeout(()=>solJustDragged=false,0);
 const under=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-drop]')?.dataset.drop,dest=solDropSpot(drag,held,under);
 if(dest&&dest!==drag.loc){sol.selected={loc:drag.loc,index:drag.index};clickSol(dest)}else updateSol();
});
// the pile a dropped card belongs to: the one the card itself covers most, among those it may go on; otherwise whatever is under the finger
function solDropSpot(drag,held,under){
 if(!held)return under;
 const moving=getPile(drag.loc).slice(drag.index);let best=null,most=held.width*held.height*.25;
 for(const p of document.querySelectorAll('[data-drop]')){
   const id=p.dataset.drop;if(id!==drag.loc&&!solFits(moving,id))continue;
   const r=p.getBoundingClientRect(),last=p.querySelector('.card:last-child')?.getBoundingClientRect(),bottom=Math.max(r.bottom,last?.bottom??0);
   const area=Math.max(0,Math.min(held.right,r.right)-Math.max(held.left,r.left))*Math.max(0,Math.min(held.bottom,bottom)-Math.max(held.top,r.top));
   if(area>most){most=area;best=id}
 }
 return best??under;
}
document.addEventListener('pointercancel',e=>{if(!e.isPrimary)return;if(solDrag?.ghost){solDrag.layer.remove();updateSol()}solDrag=null});
function solFits(moving,dest){const dst=getPile(dest);if(dest[0]==='t')return (!dst.length&&(moving[0].rank===13||solLevel().anyEmpty))||(dst.length>0&&dst.at(-1).up&&dst.at(-1).rank===moving[0].rank+1&&color(dst.at(-1))!==color(moving[0]));if(dest[0]==='f'&&moving.length===1)return (!dst.length&&moving[0].rank===1)||(dst.length>0&&dst.at(-1).suit===moving[0].suit&&dst.at(-1).rank+1===moving[0].rank);return false}
function clickSol(dest){if(!sol.selected){let pile=getPile(dest);if(pile?.length&&pile.at(-1).up)selectSol(dest,pile.length-1);return}let {loc,index}=sol.selected;if(loc===dest){sol.selected=null;saveSol();updateSol();return}let src=getPile(loc),dst=getPile(dest),moving=src.slice(index);if(!moving.length)return;if(solFits(moving,dest)){rememberSol();dst.push(...src.splice(index));if(loc[0]==='t'&&src.length)src.at(-1).up=true;sol.moves++;sol.message=sol.found.every(f=>f.length===13)?'you won! a lovely little victory.':'a lovely move.'}else sol.message='that move does not fit just yet.';sol.selected=null;saveSol();updateSol()}

window.addEventListener('hashchange',()=>render());render();if('serviceWorker'in navigator&&location.protocol.startsWith('http'))navigator.serviceWorker.register('sw.js').catch(()=>{});
