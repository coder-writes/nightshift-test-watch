"use strict";

const byId = id => document.getElementById(id);
const repo = "coder-writes/nightshift-test-watch";
const api = "https://api.github.com/repos/" + repo;
const runSelect = byId("source");
const runs = new Map();
let expanded = false;
let timer;
let replaying = false;
let refreshing = false;

function paintScene() {
  const ctx = byId("landscape").getContext("2d");
  let seed = 53;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  function box(x, y, w, h, fill) {
    ctx.fillStyle = fill;
    ctx.fillRect(Math.floor(x), Math.floor(y), w, h);
  }
  function disc(x, y, r, color) {
    for (let i = -r; i <= r; i++) {
      const dx = Math.floor(Math.sqrt(r * r - i * i));
      box(x - dx, y + i, dx * 2 + 1, 1, color);
    }
  }
  const sky = ctx.createLinearGradient(0, 0, 0, 126);
  sky.addColorStop(0, "#171947");
  sky.addColorStop(.52, "#494998");
  sky.addColorStop(.84, "#b584bf");
  sky.addColorStop(1, "#eeadab");
  box(0, 0, 576, 130, sky);
  for (let i = 0; i < 170; i++) {
    const x = random() * 576, y = random() * 85;
    box(x, y, 1, 1, random() < .35 ? "#dddfee" : "#8589cd");
    if (i % 16 === 0) {
      box(x - 1, y, 3, 1, "#c8cafd");
      box(x, y - 2, 1, 5, "#e2dfff");
    }
  }
  disc(461, 37, 30, "#fffaff09");
  disc(461, 37, 24, "#fffaff13");
  disc(461, 37, 18, "#ffedbe");
  disc(461, 37, 16, "#fff5d1");
  for (let i = 0; i < 18; i++) {
    const x = random() * 565, y = random() * 27 + 45;
    for (let j = 0; j < 4; j++) box(x + j * 6, y + (j % 2) * 2, 8 + Math.floor(random() * 20), 2, "#b5acfa36");
  }
  function ridge(offset, amplitude, phase, color, trees) {
    for (let x = 0; x < 576; x++) {
      const y = Math.floor(offset + amplitude * Math.sin(x / 30 + phase) + Math.sin(x / 12 + phase) * 3 + random() * 2);
      box(x, y, 1, 130 - y, color);
      if (trees && random() < .27) pine(x, y + 3, 7 + Math.floor(random() * trees), color);
    }
  }
  function pine(x, bottom, h, color) {
    box(x, bottom - h, 1, h, color);
    for (let y = 2; y < h - 2; y++) {
      const w = Math.floor(y * .23 * (.55 + (y % 5) / 9));
      box(x - w, bottom - h + y, 2 * w + 1, 1, color);
    }
  }
  ridge(84, 12, 2.5, "#59559a", 0);
  ridge(94, 14, 0, "#393c7b", 6);
  ridge(109, 9, 4.8, "#242854", 11);
  ridge(122, 6, 3.6, "#121733", 12);
  for (const [x,h] of [[302,35],[325,47],[338,34],[356,25],[507,37],[526,48],[542,35],[558,65],[573,84]]) pine(x,132,h,"#101530");
  box(414, 94, 43, 23, "#171932");
  box(448, 84, 5, 12, "#171932");
  for (let y=0;y<16;y++) box(425-y,80+y,22+y*2,2,"#151833");
  box(421, 99, 10, 9, "#ffd294");
  box(438, 99, 11, 9, "#fead76");
  box(425, 99, 2, 9, "#8e5a66");
  box(443, 99, 2, 9, "#8e5a66");
  box(421, 103, 28, 1, "#744651");
  for(let i=0;i<9;i++) box(450 + Math.sin(i*.83)*3,80-i*2,2+i,2,"#c6bcf24a");
}

function paintIcons() {
  const logo = byId("mark").getContext("2d");
  for(let y=0;y<20;y++) for(let x=0;x<20;x++) {
    const moon = Math.hypot(x-9,y-10)<9 && Math.hypot(x-13,y-6)>8;
    if (moon) { logo.fillStyle="#5c4aca";logo.fillRect(x,y,1,1); }
  }
  logo.fillStyle="#806ce8";logo.fillRect(13,2,1,7);logo.fillRect(11,5,5,1);
  logo.fillStyle="#169777";logo.fillRect(17,10,2,2);
  for(const id of ["planner","executor"]){
    const ctx = byId(id).getContext("2d");
    const planner = id==="planner";
    const [base,ink,body,eye]=planner?["#e9e4ff","#33275e","#aa94f7","#f1edff"]:["#d8f7ed","#193d47","#62dbb2","#baffdf"];
    const box=(x,y,w,h,fill)=>{ctx.fillStyle=fill;ctx.fillRect(x,y,w,h);};
    box(0,0,24,24,base);
    box(11,4,2,4,ink);box(10,3,4,2,body);
    box(5,7,14,12,ink);box(4,9,16,8,ink);
    box(6,8,12,10,body);box(5,10,14,6,body);
    box(7,10,10,6,ink);box(6,11,12,4,ink);
    box(2,11,2,4,ink);box(20,11,2,4,ink);
    if(planner){box(8,12,2,2,eye);box(14,12,2,2,eye);}
    else {box(8,12,3,1,eye);box(13,12,3,1,eye);box(9,13,1,1,eye);box(14,13,1,1,eye);}
    box(8,19,2,2,ink);box(14,19,2,2,ink);
  }
}

function describe(row) {
  const next = (row.next || []).join(", ");
  switch(row.event){
    case "shift.started": return row.pid ? "Started process " + row.pid + " on " + row.model : "Started a new test job on " + row.model;
    case "planner.finished": return row.why || "Selected " + row.caseId;
    case "executor.started": return "Preparing the " + row.case + " test.";
    case "recovery.waiting": return "The recovery harness killed process 3999 during the edit step.";
    case "omega.resume": return "Recovered the saved plan and resumed at " + next + ".";
    case "omega.checkpoint": return next ? "Saved progress. Next step: " + next : "Saved the final workflow state.";
    case "tirion.started": return "Tirion requested a test using " + row.model + ".";
    case "tirion.finished": return "Drafted " + row.file;
    case "pytest.finished": return row.summary + " · coverage " + row.before + "% to " + row.after + "%";
    case "sonar.finished": return row.status === "NOT_CONFIGURED" ? "SonarQube has no project connection." : "Gate status: " + row.status;
    case "shift.finished": return row.verified + " verified job · " + row.failed + " failed";
    default: return row.status || row.case || row.event;
  }
}

function status(id, value, state="") {
  const element = byId(id);
  element.classList.toggle("done",state==="done");
  element.classList.toggle("running",state==="running");
  element.textContent = value;
}

let visibleEvents=[];
function renderLog() {
  const list=byId("rows");
  list.replaceChildren();
  byId("toggle").textContent = expanded ? "Show highlights" : "Show all events";
  const events=expanded ? visibleEvents : visibleEvents.filter(row=>!["omega.checkpoint","executor.started","shift.started"].includes(row.event));
  const selected = events.length ? events : visibleEvents;
  for (const row of selected.slice().reverse()) {
    const li=document.createElement("li");
    for (const [key,content] of [["time",row.time.slice(11,19)],["type",row.event],["message",describe(row)]]) {
      const item=document.createElement("span");
      item.className=key;
      item.textContent=content;
      li.append(item);
    }
    list.append(li);
  }
}

function render(events) {
  visibleEvents=events;
  const find=name=>events.find(row=>row.event===name);
  const plan=find("planner.finished"), edit=find("tirion.finished"), tests=find("pytest.finished");
  const finished=find("shift.finished"), resume=find("omega.resume");
  const stopped=Boolean(find("recovery.waiting") && !resume);
  byId("date").textContent = new Date(events[0].time).toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric",timeZone:"UTC"});
  status("pipeline-state",finished?"Completed":stopped?"Interrupted":"Replaying",finished?"done":"running");
  status("planner-state",plan?"✓ Complete":"Planning",plan?"done":"running");
  const started=find("executor.started");
  status("executor-state",tests?"✓ Complete":stopped?"Stopped":started?"Working":"Waiting",tests?"done":started?"running":"");
  status("plan-desc",plan?"Selected " + plan.caseId.replaceAll("-"," ") + " for testing.":"Analyzing gaps in Python coverage.");
  status("edit-desc",edit?"Drafted " + edit.file.split("/").pop() + " with Tirion.":started?"Preparing a test in an isolated branch.":"Waiting for the planner.");
  status("handoff",resume?"Checkpoint restored":stopped?"Process interrupted":plan?"Plan checkpoint saved":"Awaiting checkpoint");
  const before=tests?.before,after=tests?.after;
  const percent=n=>Number.isFinite(n)?Number(n.toFixed(1))+"%":"—";
  status("before",percent(before));status("after",percent(after));status("percent",percent(after));
  status("tests",tests?.summary?.match(/\d+ passed/)?.[0]||"—");
  status("delta",tests?"+" + Number((after-before).toFixed(1)) + " pts":"Pending",tests?"done":"");
  const ring=document.querySelector(".ring");
  ring.style.setProperty("--before",percent(before||0));
  ring.style.setProperty("--after",percent(after||0));
  const gate=find("sonar.finished")?.status;
  status("gate",gate==="NOT_CONFIGURED"?"Not configured":gate||"Pending");
  renderLog();
}

function selectRun() {
  clearTimeout(timer);
  replaying=false;
  byId("replay").textContent="▶  Replay run";
  const run=runs.get(runSelect.value);
  if(run)render(run);
}
function replay() {
  if(replaying){selectRun();return;}
  const events=runs.get(runSelect.value);
  if(!events)return;
  replaying=true;
  byId("replay").textContent="■  End replay";
  let count=0;
  function step(){
    count++;
    render(events.slice(0,count));
    if(count===events.length)selectRun();
    else timer=setTimeout(step,events[count-1].event==="recovery.waiting"?1600:760);
  }
  step();
}

async function getJson(url) {
  const res=await fetch(url,{cache:"no-store",signal:AbortSignal.timeout(9000)});
  if(!res.ok)throw new Error(String(res.status));
  return res.json();
}

async function refresh() {
  if(refreshing)return;
  refreshing=true;
  byId("refresh").disabled=true;
  try{
    const data=await getJson(api+"/actions/workflows/agents.yml/runs?per_page=1");
    const run=data.workflow_runs[0];
    if(!run){status("live","GitHub · No runs yet");return;}
    const label=run.status==="completed"?run.conclusion:run.status;
    const names={success:"Verified",failure:"Run failed",in_progress:"Running",queued:"Queued",cancelled:"Cancelled"};
    const link=document.createElement("a");
    link.href="https://github.com/"+repo+"/actions/runs/"+run.id;
    link.target="_blank";link.rel="noopener";
    link.textContent="GitHub #"+run.run_number+" · "+(names[label]||label);
    byId("live").replaceChildren(link);
    if(label==="failure"){
      const details=await getJson(api+"/actions/runs/"+run.id+"/jobs").catch(()=>({jobs:[]}));
      if(details.jobs.some(job=>job.steps?.some(s=>s.name==="Check Gemini configuration" && s.conclusion==="failure")))link.textContent="GitHub · Gemini key required";
    }
    if(label==="success"||run.run_number>1){
      const latest=await getJson("https://raw.githubusercontent.com/"+repo+"/agent-runs/latest.json").catch(()=>null);
      if(!Array.isArray(latest)||!latest.some(e=>e.event==="shift.finished"&&e.verified))return;
      if(!runs.has("verified"))runSelect.add(new Option("Latest verified job","verified"));
      const firstLoad=!runs.has("verified");
      runs.set("verified",latest);
      if(firstLoad && !replaying && label==="success")runSelect.value="verified";
      if(runSelect.value==="verified"&&!replaying)selectRun();
    }
  }catch{status("live","GitHub status unavailable");}
  finally{byId("refresh").disabled=false;refreshing=false;}
}

paintScene();
paintIcons();
byId("refresh").onclick=refresh;
byId("replay").onclick=replay;
runSelect.onchange=selectRun;
byId("toggle").onclick=()=>{expanded=!expanded;renderLog();};
byId("launch").onclick=()=>byId("launch-dialog").showModal();
byId("demo").onclick=()=>{byId("video-dialog").showModal();document.querySelector("video").play().catch(()=>{});};
const watchLink = () => new URLSearchParams(location.search).get("watch")==="1";
if(watchLink())byId("video-dialog").showModal();
byId("video-dialog").onclose=()=>{
  document.querySelector("video").pause();
  if(watchLink()){
    const url=new URL(location.href);
    url.searchParams.delete("watch");
    history.replaceState(null,"",url);
  }
};
document.querySelectorAll("[data-close]").forEach(button=>button.onclick=()=>button.closest("dialog").close());
function highlight(){
  document.querySelectorAll("nav a").forEach(a=>a.classList.toggle("active",a.hash===(location.hash||"#overview")));
}
highlight();
window.addEventListener("hashchange",highlight);
async function recordedEvents() {
  const response = await fetch(byId("log-file").href,{signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw new Error("Missing recorded events");
  const text = await response.text();
  const rows = text.split("\n").filter(line=>line.startsWith("{")).map(line=>JSON.parse(line));
  if(!rows.length || rows.at(-1).event!=="shift.finished")throw new Error("Incomplete log");
  return rows;
}
recordedEvents().then(events=>{
  runs.set("recorded",events);
  byId("replay").disabled=false;
  selectRun();
}).catch(()=>{
  byId("load-error").hidden=false;
  status("load-error","Could not load the recorded events. The original log is available under Evidence.");
});
refresh();
setInterval(()=>{if(!document.hidden)refresh();},90000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)refresh();});
