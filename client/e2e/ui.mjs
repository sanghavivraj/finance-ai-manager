// Browser end-to-end test: clicks through the real app like a person (register, add / edit / delete money, budgets,
// goals, charts, AI chat, settings, theme, phone menu). Needs the API (scratch DB) and the dev server running:
//   API:  cd server && PORT=5051 DB_NAME=finance_demo REGISTER_RATE_MAX=5000 node index.js
//   Web:  cd client && VITE_API=http://localhost:5051 VITE_PORT=3012 npx vite
//   Test: cd client && BASE=http://localhost:3012 npm run test:e2e
import puppeteer from 'puppeteer-core';
const B=process.env.BASE||'http://localhost:3012', sleep=ms=>new Promise(r=>setTimeout(r,ms));
let pass=0; const fails=[]; const ok=(c,n,x='')=>{ if(c)pass++; else {fails.push(n+' '+x); console.log('  ✗',n,x);} };
const sec=t=>console.log('\n'+t);
const b=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:'new'});
const p=await b.newPage(); await p.setViewport({width:1280,height:950});
const errs=[]; p.on('pageerror',e=>errs.push('PAGEERR '+e.message.slice(0,150))); p.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource|API Error|status of 4|status of 5/.test(m.text()))errs.push('CONSOLE '+m.text().slice(0,150))});
await p.emulateMediaFeatures([{name:'prefers-color-scheme',value:'light'}]);
const text=async()=>p.evaluate(()=>document.body.innerText);
const has=async(re)=>re.test(await text());
const clickText=async(t,sel='button,a,[role=tab],[role=radio],label')=>p.evaluate((t,sel)=>{const e=[...document.querySelectorAll(sel)].find(x=>x.offsetParent!==null&&x.textContent.trim().includes(t));if(!e)return false;e.click();return true},t,sel);
const setVal=async(id,v)=>{await p.waitForSelector('#'+id,{timeout:5000});await p.$eval('#'+id,e=>{e.focus();e.select()});await p.keyboard.type(String(v))};   // select-all then type (works for number inputs too)
const typeId=async(id,v)=>setVal(id,v);
const go=async(path,w=1800)=>{await p.goto(B+path,{waitUntil:'domcontentloaded'});await sleep(w)};
const dialog=async()=>p.evaluate(()=>!!document.querySelector('[role=dialog]'));
const email=`ui_${Date.now()}@example.test`;

sec('REGISTER / LOGIN / LOGOUT');
await go('/register');
ok(await has(/Full Name/),'register page shows');
await p.click('label[for=reg-name]'); ok(await p.evaluate(()=>document.activeElement?.id==='reg-name'),'clicking the "Full Name" label focuses the field');
await typeId('reg-name','UI Tester'); await typeId('reg-email',email); await typeId('reg-password','short');
await clickText('Create','button[type=submit]') || await p.click('button[type=submit]'); await sleep(800);
ok(/register/.test(p.url()),'a too-short password does not register');
await typeId('reg-password','Strict#Pass123'); await p.click('button[type=submit]'); await sleep(3000);
ok(!/register|login/.test(p.url()),'valid registration lands inside the app',p.url());
ok(await has(/Dashboard|Welcome|financial|money/i),'app shell shows after registering');
// welcome overlay or onboarding
await sleep(2500);
await go('/'); ok(await has(/Add your income|Log your first expense|Add income|get started|Welcome/i),'a brand-new user sees onboarding / empty-state guidance');
ok(!(await has(/NaN|undefined|Infinity/)),'empty dashboard has no NaN/undefined');
await clickText('Logout'); await sleep(1500); ok(/login/.test(p.url()),'logout returns to login');
await go('/login'); await typeId('login-email',email); await typeId('login-password','wrong-password'); await p.click('button[type=submit]'); await sleep(1500);
ok(/login/.test(p.url())&&await has(/invalid|incorrect|wrong/i),'wrong password shows an error and stays on login');
await typeId('login-password','Strict#Pass123'); await p.click('button[type=submit]'); await sleep(3000); ok(!/login/.test(p.url()),'correct password logs in');
await go('/transactions'); await p.reload({waitUntil:'domcontentloaded'}); await sleep(2000); ok(/transactions/.test(p.url()),'staying logged in after reload');
await p.evaluate(()=>localStorage.removeItem('token')); await go('/budgets'); ok(/login/.test(p.url()),'a protected page redirects to login when logged out');
await go('/forgot-password'); ok(await has(/forgot|reset|email/i),'forgot-password page shows'); await typeId('fp-email',email); await p.click('button[type=submit]'); await sleep(1500);
ok(!(await has(/undefined|NaN|500/)),'forgot-password request answers cleanly');
// log back in
await go('/login'); await typeId('login-email',email); await typeId('login-password','Strict#Pass123'); await p.click('button[type=submit]'); await sleep(2500);

sec('INCOME (modal)');
await go('/transactions?tab=income');
await clickText('Add Income'); await sleep(900); ok(await dialog(),'Add Income opens a dialog');
ok(await p.evaluate(()=>document.activeElement?.id==='inc-title-amount'),'the amount field is focused automatically');
await p.keyboard.press('Escape'); await sleep(600); ok(!(await dialog()),'Escape closes the dialog');
await clickText('Add Income'); await sleep(700);
let dis=await p.evaluate(()=>[...document.querySelectorAll('button[type=submit]')].find(x=>/Enter an amount/.test(x.textContent))?.disabled); ok(dis===true,'submit is disabled until amount + source are filled');
await p.type('#inc-title-amount','75000'); await clickText('Salary','[role=dialog] button'); await sleep(500);
ok(await has(/75,000/),'the live preview shows the new amount');
ok(await p.evaluate(()=>document.getElementById('is_salary').checked),'choosing "Salary" ticks the salary switch');
await p.evaluate(()=>[...document.querySelectorAll('[role=dialog] button[type=submit]')][0].click()); await sleep(2500);
ok(!(await dialog()),'dialog closes after saving'); ok(await has(/75,000/),'saved income appears in the list');
// edit
await p.evaluate(()=>document.querySelector('button svg.lucide-edit-2, button[title*=Edit], button[aria-label*=Edit]')?.closest('button')?.click()); await sleep(900);
if(await dialog()){ ok(await p.evaluate(()=>parseFloat(document.getElementById('inc-title-amount').value)===75000),'editing pre-fills the amount'); await setVal('inc-title-amount','80000'); await p.evaluate(()=>[...document.querySelectorAll('[role=dialog] button[type=submit]')][0].click()); await sleep(2200); ok(await has(/80,000/),'edited income shows the new amount'); } else ok(false,'edit income opens a dialog');

sec('EXPENSES (modal)');
await go('/transactions?tab=expenses');
await clickText('Add Expense'); await sleep(900); ok(await dialog(),'Add Expense opens a dialog');
await p.type('#exp-title-amount','1500'); await clickText('+₹500','[role=dialog] button'); await sleep(300);
ok(await p.evaluate(()=>document.getElementById('exp-title-amount').value==='2000'),'quick-amount +₹500 adds to the amount');
await p.evaluate(()=>[...document.querySelectorAll('input[name=exp-category]')].find(i=>i.closest('label').textContent.includes('Food')).closest('label').click()); await sleep(700);
ok(await has(/Money left this month/),'live effect panel appears after picking a category');
ok(await has(/Log ₹2,000 under Food/),'submit label states exactly what will happen');
await p.type('#exp-merchant','Test Cafe'); await p.evaluate(()=>[...document.querySelectorAll('[role=dialog] button[type=submit]')][0].click()); await sleep(2500);
ok(!(await dialog()),'expense dialog closes after saving'); ok(await has(/Test Cafe/),'new expense is in the list');
// validation: future date
await clickText('Add Expense'); await sleep(700); await p.type('#exp-title-amount','50');
await p.evaluate(()=>[...document.querySelectorAll('input[name=exp-category]')][0].closest('label').click());
const fut=new Date(Date.now()+10*864e5).toISOString().split('T')[0]; await p.$eval('#exp-date',(e,v)=>{const s=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;s.call(e,v);e.dispatchEvent(new Event('input',{bubbles:true}));},fut);
await p.evaluate(()=>[...document.querySelectorAll('[role=dialog] button[type=submit]')][0].click()); await sleep(1500);
ok(await dialog(),'a future-dated expense is rejected (dialog stays open)'); ok(await has(/Failed|invalid|future/i),'user is told why it failed');
await p.keyboard.press('Escape'); await sleep(500);
// delete
await p.evaluate(()=>document.querySelector('button[title*=Delete], button[aria-label*=Delete]')?.click()); await sleep(800);
ok(await has(/delete/i)&&await dialog()||await has(/Are you sure/i),'delete asks for confirmation');
await clickText('Cancel'); await sleep(500);

sec('TRANSACTIONS PAGE');
await go('/transactions'); ok(await has(/money in/i)&&await has(/money out/i)&&await has(/left this month/i),'summary tiles show');
ok(await has(/Test Cafe/)&&await has(/Salary/),'All tab shows both an expense and an income');
await p.type('input[type=search]','cafe'); await sleep(600); ok(await has(/Test Cafe/)&&!(await has(/Salary/)),'search narrows the list');
await p.$eval('input[type=search]',e=>{const s=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;s.call(e,'zzzzz');e.dispatchEvent(new Event('input',{bubbles:true}))}); await sleep(500); ok(await has(/Nothing matches/),'an empty search says so');
await clickText('Expenses','[role=tab]'); await sleep(900); ok(/tab=expenses/.test(p.url()),'Expenses tab updates the URL'); await clickText('Income','[role=tab]'); await sleep(900); ok(/tab=income/.test(p.url()),'Income tab updates the URL');
await go('/expenses'); ok(/transactions\?tab=expenses/.test(p.url()),'old /expenses link redirects'); await go('/income'); ok(/transactions\?tab=income/.test(p.url()),'old /income link redirects');

sec('BUDGETS');
await go('/budgets',2500); ok(await has(/Guardrails|Budget/i),'budgets page shows');
ok(!(await has(/NaN|undefined|Infinity/)),'budgets page has no NaN');
await clickText('Recalibrate'); await sleep(900); ok(await dialog(),'Recalibrate opens a dialog');
await setVal('recal-title-amount','40000'); await sleep(400); const dim=new Date(new Date().getFullYear(),new Date().getMonth()+1,0).getDate(), perDay=Math.round(40000/dim).toLocaleString('en-IN');
ok(await has(/safe per day/i)&&await has(new RegExp(perDay)),`recalibrate shows safe per day (40000/${dim} = ₹${perDay})`);
await p.evaluate(()=>[...document.querySelectorAll('[role=dialog] button[type=submit]')][0].click()); await sleep(3000); ok(!(await dialog()),'recalibrate applies and closes'); ok(await has(/Food/)&&await has(/Bills/),'budget cards appear after recalibrating');
await p.evaluate(()=>{const c=[...document.querySelectorAll('[role=button][aria-label$="Edit limit"]')].find(x=>x.getAttribute('aria-label').startsWith('Food'));c.focus();});
await p.keyboard.press('Enter'); await sleep(800); ok(await dialog(),'a budget card opens its limit dialog from the keyboard (Enter)');
await setVal('limit-title-amount','6500'); await sleep(300); ok(await has(/safe to spend per day/i),'limit dialog shows safe-to-spend');
await p.evaluate(()=>[...document.querySelectorAll('[role=dialog] button[type=submit]')][0].click()); await sleep(2000); ok(!(await dialog())&&await has(/6,500/),'a single category limit can be changed');
await clickText('Smart Purchase'); await sleep(900); ok(await has(/purchase|item|price/i),'purchase assistant opens'); await p.keyboard.press('Escape'); await sleep(500);

sec('GOALS');
await go('/goals',2200); await clickText('New Savings Goal'); await sleep(800); ok(await dialog(),'new-goal dialog opens');
await p.type('#goal-title-amount','50000'); await p.type('#goal-name','Test Bike'); await clickText('1 year','[role=dialog] button'); await sleep(500);
ok(await has(/a month to get/),'goal dialog shows a monthly plan'); await p.evaluate(()=>[...document.querySelectorAll('[role=dialog] button[type=submit]')][0].click()); await sleep(2500);
ok(await has(/Test Bike/),'goal appears in the vault'); ok(await p.evaluate(()=>!!document.querySelector('svg[aria-label*="saved"]')),'the goal has a jar');
await clickText('Deposit Funds'); await sleep(800); await p.type('#dep-title-amount','5000'); await sleep(300); ok(await has(/After this: 10%/),'deposit preview shows 10%');
await p.evaluate(()=>[...document.querySelectorAll('[role=dialog] button[type=submit]')][0].click()); await sleep(2000); ok(await has(/5,000/),'deposit raised the saved amount');
await go('/transactions',2500); ok(await has(/Test Bike/)&&await has(/Savings/),'the deposit also shows up in Transactions');
await go('/goals',2000); await p.evaluate(()=>document.querySelector('button[title="Delete Goal"]')?.click()); await sleep(700); await clickText('Delete','[role=dialog] button, button'); await sleep(1500);

sec('DASHBOARD');
await go('/',3000); ok(await has(/Monthly Money Flow/),'flow card shows'); ok(!(await has(/NaN|undefined|Infinity/)),'dashboard has no NaN');
await clickText('Pump'); await sleep(1200); ok(await p.evaluate(()=>!!document.querySelector('svg[aria-label^="Pump chart"]')),'Pump view renders'); await p.reload({waitUntil:'domcontentloaded'}); await sleep(2500); ok(await p.evaluate(()=>!!document.querySelector('svg[aria-label^="Pump chart"]')),'Pump choice is remembered after reload');
await clickText('Flow','button[aria-pressed]'); await sleep(900); ok(await p.evaluate(()=>!!document.querySelector('svg[aria-label^="Flow chart"]')),'Flow view renders');
await p.evaluate(()=>{const g=document.querySelector('svg[aria-label^="Flow chart"] g[role=button]');g.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:300,clientY:300}))}); await sleep(700); ok(await p.evaluate(()=>!!document.querySelector('[role=dialog][aria-label$="expenses"]')),'clicking a category opens the expense box');
await p.keyboard.press('Escape'); await sleep(400);
await clickText('Ask'); await sleep(900); ok(await dialog()||await has(/Ask/i),'Ask Your Money opens');
await p.keyboard.press('Escape');

sec('DNA / PEER / REPORTS / CATEGORIES');
await go('/financial-dna',2500); ok(!(await has(/NaN|undefined|Infinity/)),'DNA page has no NaN'); ok(await has(/Balanced|Fortress|Leveraged|Splurger|Seeker|Discover/),'DNA shows a persona or the empty state');
await go('/peer-check',2500); ok(!(await has(/NaN|undefined|Infinity/)),'Peer page has no NaN'); ok(await has(/Peer Check/),'Peer page shows');
const tierBtn=await p.evaluate(()=>[...document.querySelectorAll('button')].filter(x=>/Tier/.test(x.textContent)).length); if(tierBtn>1){ await p.evaluate(()=>[...document.querySelectorAll('button')].filter(x=>/Tier/.test(x.textContent))[0].click()); await sleep(1500); ok(!(await has(/NaN|undefined/)),'switching income tier works'); }
await go('/reports',2500); ok(await has(/Monthly Report/)&&!(await has(/NaN|undefined|Infinity/)),'reports page works');
await go('/categories',2000); await clickText('Generate code'); await sleep(1200); ok(await p.evaluate(()=>/\b[0-9A-F]{8}\b/.test(document.body.innerText)),'Telegram link code is shown');
const before=await p.evaluate(()=>document.querySelectorAll('button').length); await p.evaluate(()=>{const t=[...document.querySelectorAll('button')].find(x=>x.getAttribute('aria-pressed')!==null||x.getAttribute('role')==='switch');t&&t.click()}); await sleep(900);

sec('THEME / NAVIGATION / MOBILE');
await go('/',2000); const d0=await p.evaluate(()=>document.documentElement.classList.contains('dark')); await p.evaluate(()=>document.querySelector('button[aria-label^="Switch to"]').click()); await sleep(600); ok(await p.evaluate(()=>document.documentElement.classList.contains('dark'))!==d0,'theme toggle flips dark mode');
for(const r of ['/','/budgets','/transactions','/goals','/financial-dna','/peer-check','/reports','/categories']){ await go(r,1500); ok(!(await has(/Something went wrong|Cannot read|Unexpected/i)),'no crash screen on '+r); }
await p.setViewport({width:390,height:800,isMobile:true,hasTouch:true}); await go('/',2000);
ok(await p.evaluate(()=>document.documentElement.scrollWidth<=391),'mobile: no sideways scrolling on the dashboard');
await clickText('More','nav button'); await sleep(600); ok(await has(/Financial DNA/)&&await has(/Logout/),'mobile More menu lists the other pages');
await clickText('Money','nav a'); await sleep(1500); ok(/transactions/.test(p.url()),'mobile bottom bar: Money opens Transactions');
ok(await p.evaluate(()=>document.documentElement.scrollWidth<=391),'mobile: no sideways scrolling on Transactions');

sec('AI CHAT & SETTINGS');
await p.setViewport({width:1280,height:950,isMobile:false});
await go('/',2500); await clickText('Ask'); await sleep(900); ok(await dialog(),'Ask Your Money opens');
ok(await has(/never sent/i)||await has(/Your name, email and password/i),'the chat states what is sent to the AI provider');
ok(await p.evaluate(()=>document.getElementById('ask-input')?.placeholder.includes('हिंदी')),'the input invites Hindi and Gujarati questions');
await p.type('#ask-input','How much did I spend on food?'); await p.keyboard.press('Enter'); await sleep(9000);
ok(await has(/How much did I spend on food/)&&(await p.evaluate(()=>document.querySelectorAll('[role=dialog] .rounded-2xl').length>3)),'a question gets a reply (or a polite error), never a blank chat');
await p.keyboard.press('Escape'); await sleep(500); ok(!(await dialog()),'Escape closes the chat');
await go('/categories',2000); ok(await has(/Telegram alerts/)&&await has(/Repeating payments/)&&await has(/Account security/),'settings shows alerts, repeating payments and security');
const alerts0=await p.evaluate(()=>document.getElementById('alerts-switch').checked); await p.click('label[for=alerts-switch]'); await sleep(900);
ok(await p.evaluate(()=>document.getElementById('alerts-switch').checked)!==alerts0,'the alerts switch flips'); await p.reload({waitUntil:'domcontentloaded'}); await sleep(2200);
ok(await p.evaluate(()=>document.getElementById('alerts-switch').checked)!==alerts0,'the alerts choice is remembered after reload');
await clickText('Sign out other devices'); await sleep(1200); ok(!/login/.test(p.url()),'signing out other devices keeps this device signed in'); await go('/transactions',1500); ok(!/login/.test(p.url()),'and the fresh token works on the next page');
await go('/transactions',1800); await clickText('Expense','button.premium-btn'); await sleep(800); await p.type('#exp-title-amount','120'); await p.type('#exp-merchant','Chai Point'); await sleep(900);
await p.evaluate(()=>[...document.querySelectorAll('input[name=exp-category]')][0].closest('label').click()); await p.evaluate(()=>[...document.querySelectorAll('[role=dialog] button[type=submit]')][0].click()); await sleep(2200);
await clickText('Expense','button.premium-btn'); await sleep(800); await p.type('#exp-title-amount','90'); await p.type('#exp-merchant','chai point'); await sleep(800);
await p.evaluate(()=>[...document.querySelectorAll('input[name=exp-category]')][0].closest('label').click()); await p.evaluate(()=>[...document.querySelectorAll('[role=dialog] button[type=submit]')][0].click()); await sleep(2200);
await clickText('Expense','button.premium-btn'); await sleep(800); await p.type('#exp-title-amount','60'); await p.type('#exp-merchant','CHAI POINT'); await sleep(1500);
ok(await has(/Usually Food/),'after two entries the form suggests the usual category for a merchant');
await p.keyboard.press('Escape'); await sleep(400);

console.log('\nJS errors:',errs.length?'\n'+[...new Set(errs)].join('\n'):'none');
console.log(`\n${pass} passed, ${fails.length} failed`); if(fails.length)console.log(fails.map(f=>' - '+f).join('\n'));
await b.close();
