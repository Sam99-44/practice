



(()=>{
const side=document.querySelector('.po-standard-nav'),shell=document.querySelector('.po-standard-shell'),toggle=document.querySelector('#menuToggle,#menuToggleBtn');if(!side||!shell||!toggle)return;
const mobile=matchMedia('(max-width:800px)'),backdrop=document.createElement('button');backdrop.className='po-unified-backdrop';backdrop.type='button';backdrop.hidden=true;backdrop.setAttribute('aria-label','Close navigation');document.body.append(backdrop);
function sync(){const open=mobile.matches&&shell.classList.contains('nav-open');backdrop.hidden=!open;document.documentElement.classList.toggle('po-unified-open',open);toggle.setAttribute('aria-expanded',String(mobile.matches?open:!shell.classList.contains('nav-hidden')));side.inert=mobile.matches?!open:shell.classList.contains('nav-hidden');}
function close(){shell.classList.remove('nav-open');sync();toggle.focus();}
toggle.addEventListener('click',e=>{e.preventDefault();e.stopImmediatePropagation();shell.classList.toggle(mobile.matches?'nav-open':'nav-hidden');sync();if(mobile.matches&&shell.classList.contains('nav-open'))side.querySelector('a,button:not(.po-mobile-navigation)')?.focus();},true);
backdrop.addEventListener('click',close);document.addEventListener('keydown',e=>{if(e.key==='Escape'&&mobile.matches&&shell.classList.contains('nav-open'))close();});
side.addEventListener('click',e=>{if(mobile.matches&&e.target.closest('a,.po-subnav,[data-portal-tab]')){shell.classList.remove('nav-open');sync();}});
mobile.addEventListener('change',()=>{shell.classList.remove('nav-open','nav-hidden');sync();});
const header=document.querySelector('.po-topbar,.topbar,header');if(header){const resize=()=>shell.style.setProperty('--po-header-height',header.offsetHeight+'px');resize();new ResizeObserver(resize).observe(header);}
if(side.dataset.ownDisclosures==='true')side.querySelectorAll('.nav-disclosure').forEach(b=>b.addEventListener('click',()=>{const open=b.getAttribute('aria-expanded')==='true';b.setAttribute('aria-expanded',String(!open));const target=document.getElementById(b.getAttribute('aria-controls'));if(target)target.hidden=open;}));
if(document.getElementById('poAnnouncementSignOut'))document.getElementById('poAnnouncementSignOut').addEventListener('click',()=>document.getElementById('logoutBtn').click());
sync();})();
(()=>{const label=document.querySelector('.po-standard-nav [data-po-account-label]');const name=document.querySelector('#accountName,#topAccountName');if(!label||!name)return;const update=()=>{const text=name.textContent.trim();if(text&&!['Loading...','Practice Online','Account','Learner'].includes(text))label.textContent=text;};update();new MutationObserver(update).observe(name,{childList:true,subtree:true,characterData:true});})();
