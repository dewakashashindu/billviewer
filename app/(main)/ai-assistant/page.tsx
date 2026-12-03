"use client";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import ChefBot from "./ChefBot";
import ChefBotLoader from "./ChefBotLoader";
import "./assistant.css";

type Facts={topic:string;location:string;date?:string;asOf?:string;basis?:string;netSales?:number;billCount?:number;averageBill?:number;format?:string;context?:{metrics:string[];dimension:string;from:string;to:string;filters:unknown;compare?:string};chart?:{points:{label:string;value:number}[]};sections?:{title:string;format?:string;points:{label:string;value:number}[];rows?:string[]}[];compare?:{previousPeriod:string;previousValue:number|null;changePercent:number|null;mode?:string};items?:{name:string;code?:string;unit?:string;quantity?:number;revenue?:number;stock?:number;reorderLevel?:number;value?:number|null;display?:string}[]};
type AgentChart = { type: "bar" | "line" | "pie" | "doughnut"; title: string; labels: string[]; datasets: { label: string; data: number[] }[] };
type AgentTable = { title?: string; columns: string[]; rows: (string | number | null)[][] };
type Message = { id: number; text: string; role: "user" | "assistant"; facts?:Facts; charts?: AgentChart[]; table?: AgentTable };
const suggestions = [
  { icon: "sales", title: "Today’s sales", description: "Net sales for today", prompt: "Show today's sales." },
  { icon: "stock", title: "This month", description: "Sales so far this month", prompt: "Show this month sales." },
  { icon: "trend", title: "Top-selling items", description: "Today’s top items by quantity", prompt: "Show top selling items today." },
  { icon: "trend", title: "Sales by location", description: "This month, all locations", prompt: "Show sales by location this month." },
  { icon: "sales", title: "Payment methods", description: "Today’s collections by method", prompt: "Show payment methods today." },
  { icon: "forecast", title: "Compare periods", description: "This month vs previous period", prompt: "Compare this month net sales with the previous period." },
  { icon: "trend", title: "Most profitable items", description: "This month, recorded item cost", prompt: "Show the most profitable items this month." },
  { icon: "sales", title: "Vs last year", description: "This month vs same period last year", prompt: "Compare this month net sales with the same period last year." },
];
function compactValue(v:number){const a=Math.abs(v);if(a>=1000000)return `${(v/1000000).toFixed(1)}M`;if(a>=1000)return `${(v/1000).toFixed(1)}k`;return `${Math.round(v)}`}
function fullValue(v:number,format?:string){return format==='currency'?`LKR ${v.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}`:format==='percent'?`${v.toLocaleString(undefined,{maximumFractionDigits:2})}%`:v.toLocaleString(undefined,{maximumFractionDigits:2})}
function BarChart({points,format}:{points:{label:string;value:number}[];format?:string}){
 const shown=points.slice(0,8);
 const max=Math.max(...shown.map(pt=>pt.value),0);if(!(max>0))return null;
 const W=560,H=196,TOP=20,BOT=24,BARH=H-TOP-BOT,bw=W/shown.length,step=Math.max(1,Math.ceil(shown.length/6));
 // Inventory labels look like "01_1 · WHITE VINEGAR": chart the item name and
 // add the location code back only when the same item repeats.
 const names=shown.map(pt=>{const parts=pt.label.split(' · ');return {loc:parts.length>1?parts[0]:'',name:parts.length>1?parts.slice(1).join(' · '):pt.label}});
 const dupes=new Set(names.filter((n,i)=>names.findIndex(m=>m.name===n.name)!==i).map(n=>n.name));
 const short=(l:string)=>/^\d{4}-\d{2}-\d{2}$/.test(l)?l.slice(5):l.length>13?`${l.slice(0,12)}…`:l;
 const labelOf=(i:number)=>short(dupes.has(names[i].name)&&names[i].loc?`${names[i].name} (${names[i].loc})`:names[i].name);
 return <svg className="assistant-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Results chart">{shown.map((pt,i)=>{const h=Math.max(2,(pt.value/max)*BARH),x=i*bw+Math.min(6,bw*0.18),w=Math.max(2,bw-Math.min(12,bw*0.36));return <g key={i}><title>{`${pt.label}: ${fullValue(pt.value,format)}`}</title><rect className="assistant-chart-bar" x={x} y={TOP+BARH-h} width={w} height={h} rx={3}/>{shown.length<=14&&<text className="assistant-chart-value" x={x+w/2} y={TOP+BARH-h-5} textAnchor="middle">{compactValue(pt.value)}</text>}{i%step===0&&<text className="assistant-chart-label" x={x+w/2} y={H-6} textAnchor="middle">{labelOf(i)}</text>}</g>})}</svg>;
}
const CHART_COLORS = ["#f5a623", "#e07a5f", "#81b29a", "#f2cc8f", "#3d405b", "#9b5de5", "#00bbf9", "#00f5d4"];
function DynamicChart({chart}:{chart:AgentChart}){
 const vals = chart.datasets?.[0]?.data || [];
 const labels = chart.labels || [];
 if(!vals.length) return null;
 if(chart.type==="pie" || chart.type==="doughnut"){
  const total = vals.reduce((a,b)=>a+Math.max(0,b),0) || 1;
  let acc = 0;
  const r = 70, cx = 90, cy = 90;
  return <div className="dyn-chart-box">
   {chart.title && <div className="dyn-chart-title">{chart.title}</div>}
   <div className="dyn-pie-wrap">
    <svg viewBox="0 0 180 180" width="160" height="160" role="img" aria-label={chart.title}>
     {vals.map((v,i)=>{
      const pct = Math.max(0,v)/total;
      const start = acc * 2 * Math.PI - Math.PI/2;
      acc += pct;
      const end = acc * 2 * Math.PI - Math.PI/2;
      const large = pct > 0.5 ? 1 : 0;
      const x1 = cx + r*Math.cos(start), y1 = cy + r*Math.sin(start);
      const x2 = cx + r*Math.cos(end), y2 = cy + r*Math.sin(end);
      const d = `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z`;
      return <path key={i} d={d} fill={CHART_COLORS[i % CHART_COLORS.length]}><title>{`${labels[i]||""}: ${v.toLocaleString()}`}</title></path>;
     })}
     {chart.type==="doughnut" && <circle cx={cx} cy={cy} r={38} fill="#1a130d"/>}
    </svg>
    <div className="dyn-pie-legend">
     {labels.map((l,i)=><div key={i} className="dyn-legend-item"><span className="dyn-dot" style={{background:CHART_COLORS[i%CHART_COLORS.length]}}/><span>{l}: <strong>{(vals[i]??0).toLocaleString()}</strong></span></div>)}
    </div>
   </div>
  </div>;
 }
 if(chart.type==="line"){
  const W=560, H=180, PAD=28, max=Math.max(...vals,1);
  const pts = vals.map((v,i)=>{
   const x = PAD + (vals.length>1 ? (i/(vals.length-1))*(W-PAD*2) : (W-PAD*2)/2);
   const y = H - PAD - (Math.max(0,v)/max)*(H-PAD*2);
   return `${x},${y}`;
  }).join(" ");
  return <div className="dyn-chart-box">
   {chart.title && <div className="dyn-chart-title">{chart.title}</div>}
   <svg className="assistant-chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={chart.title}>
    <polyline fill="none" stroke="#f5a623" strokeWidth="2.5" points={pts}/>
    {vals.map((v,i)=>{
     const x = PAD + (vals.length>1 ? (i/(vals.length-1))*(W-PAD*2) : (W-PAD*2)/2);
     const y = H - PAD - (Math.max(0,v)/max)*(H-PAD*2);
     return <g key={i}><circle cx={x} cy={y} r="4" fill="#f5a623"><title>{`${labels[i]||""}: ${v.toLocaleString()}`}</title></circle><text className="assistant-chart-label" x={x} y={H-6} textAnchor="middle">{String(labels[i]||"").slice(0,10)}</text></g>;
    })}
   </svg>
  </div>;
 }
 return <div className="dyn-chart-box">
  {chart.title && <div className="dyn-chart-title">{chart.title}</div>}
  <BarChart points={labels.map((l,i)=>({label:l,value:vals[i]??0}))}/>
 </div>;
}
function DynamicTable({table}:{table:AgentTable}){
 if(!table.columns?.length) return null;
 return <div className="dyn-table-wrap">
  {table.title && <div className="dyn-chart-title">{table.title}</div>}
  <div className="dyn-table-scroll">
   <table className="dyn-table">
    <thead><tr>{table.columns.map((c,i)=><th key={i}>{c}</th>)}</tr></thead>
    <tbody>{table.rows.map((r,i)=><tr key={i}>{r.map((cell,j)=><td key={j}>{cell===null||cell===undefined?"—":typeof cell==="number"?cell.toLocaleString():String(cell)}</td>)}</tr>)}</tbody>
   </table>
  </div>
 </div>;
}
function exportToExcel(m:Message){
 const cols=m.table?.columns || (m.charts?.[0]?.labels?.length?["Label",...(m.charts[0].datasets||[]).map(d=>d.label||"Value")]:["Summary"]);
 const rows=m.table?.rows || (m.charts?.[0]?.labels?.length?m.charts[0].labels.map((l,i)=>[l,...(m.charts![0].datasets||[]).map(d=>d.data?.[i]??0)]):[[m.text]]);
 const esc=(v:unknown)=>`"${String(v??"").replace(/"/g,'""')}"`;
 const csv="\uFEFF"+[cols.map(esc).join(","),...rows.map(r=>r.map(esc).join(","))].join("\r\n");
 const blob=new Blob([csv],{type:"text/csv;charset=utf-8;"});
 const a=document.createElement("a");
 a.href=URL.createObjectURL(blob);
 a.download=`echef-report-${m.id}.csv`;
 a.click();
 URL.revokeObjectURL(a.href);
}
function exportChartPng(msgId:number){
 const container=document.getElementById(`msg-charts-${msgId}`);
 const svg=container?.querySelector("svg");
 if(!svg)return;
 const xml=new XMLSerializer().serializeToString(svg);
 const img=new Image();
 img.onload=()=>{
  const canvas=document.createElement("canvas");
  canvas.width=img.width||800;
  canvas.height=img.height||400;
  const ctx=canvas.getContext("2d");
  if(!ctx)return;
  ctx.fillStyle="#1a130d";
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(img,0,0);
  const a=document.createElement("a");
  a.href=canvas.toDataURL("image/png");
  a.download=`echef-chart-${msgId}.png`;
  a.click();
 };
 img.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(xml);
}
function exportToPdf(m:Message){
 const w=window.open("","_blank","width=900,height=700");
 if(!w)return;
 const tableHtml=m.table?.columns?.length?`<h3>${m.table.title||"Report Table"}</h3><table><thead><tr>${m.table.columns.map(c=>`<th>${c}</th>`).join("")}</tr></thead><tbody>${m.table.rows.map(r=>`<tr>${r.map(c=>`<td>${c??"—"}</td>`).join("")}</tr>`).join("")}</tbody></table>`:"";
 w.document.write(`<!doctype html><html><head><title>EChef Report</title><style>body{font-family:Arial,sans-serif;padding:28px;color:#222}h2{color:#b45309}table{width:100%;border-collapse:collapse;margin-top:14px;font-size:12px}th,td{border:1px solid #ddd;padding:7px 9px;text-align:left}th{background:#f5efe6}</style></head><body><h2>EChef Business Report</h2><p style="white-space:pre-wrap;line-height:1.5">${m.text}</p>${tableHtml}<script>window.onload=()=>{window.print();}</script></body></html>`);
 w.document.close();
}
function Icon({name}:{name:string}) {return <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{name==='sales'?<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>:name==='stock'?<path d="M21 8l-9-5-9 5 9 5zM3 8v8l9 5 9-5V8M12 13v8"/>:name==='trend'?<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>:name==='forecast'?<><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>:<path d="M12 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/>}</svg>}
type TemplateItem = {
  id: number;
  name: string;
  instructions: string;
  defaultOutput: "auto" | "pdf" | "excel" | "image" | "chat";
  includeCharts: boolean;
  deepCompare: boolean;
};
export default function AssistantPage() {
 const lastContext=useRef<{question:string;context:unknown}|null>(null);
 const [draft,setDraft]=useState(""); const [messages,setMessages]=useState<Message[]>([]); const input=useRef<HTMLTextAreaElement>(null); const nextId=useRef(0); const scrollArea=useRef<HTMLDivElement>(null); const followLatest=useRef(true); const [busy,setBusy]=useState(false); const pending=useRef<AbortController|null>(null);
 const [templateOpen,setTemplateOpen]=useState(false);
 const [templates,setTemplates]=useState<TemplateItem[]>([]);
 const [editingId,setEditingId]=useState<number|null>(null);
 const [expandedId,setExpandedId]=useState<number|null>(null);
 const [tplName,setTplName]=useState("");
 const [tplInstructions,setTplInstructions]=useState("");
 const [tplOutput,setTplOutput]=useState<TemplateItem["defaultOutput"]>("auto");
 const [tplCharts,setTplCharts]=useState(true);
 const [tplCompare,setTplCompare]=useState(false);
 useEffect(()=>()=>pending.current?.abort(),[]);
 useEffect(()=>{
  fetch('/api/ai-templates').then(r=>r.ok?r.json():null).then(d=>{if(d?.templates?.length)setTemplates(d.templates);}).catch(()=>{});
 },[]);
 useEffect(()=>{const area=scrollArea.current;if(area && followLatest.current) area.scrollTop=area.scrollHeight;},[messages]);
 async function submit(e?:FormEvent){
  e?.preventDefault();const value=draft.trim();if(!value||busy)return;
  followLatest.current=true;const controller=new AbortController();pending.current=controller;setBusy(true);setDraft("");
  setMessages(prev=>[...prev,{id:nextId.current++,role:"user",text:value}]);
  try{
   const matchedTemplate=templates.find(t=>t.name.toLowerCase()===value.toLowerCase());
   const endpoint=matchedTemplate?'/api/ai-agent':'/api/ai-assistant';
   const payload=matchedTemplate?{question:value,template:matchedTemplate}:{question:value,...(lastContext.current?{previous:lastContext.current}:{})};
   const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:controller.signal});
   const data=await response.json();if(!response.ok)throw new Error(data.error||'Unable to answer right now.');if(controller.signal.aborted)return;if(data.facts?.context)lastContext.current={question:value,context:data.facts.context};setMessages(prev=>[...prev,{id:nextId.current++,role:'assistant',text:data.answer,facts:data.facts,charts:data.charts,table:data.table}]);
  }
  catch(error){if(controller.signal.aborted)return;setMessages(prev=>[...prev,{id:nextId.current++,role:'assistant',text:error instanceof Error?error.message:'Unable to answer right now.'}]);}
  finally{if(pending.current===controller){pending.current=null;setBusy(false)}}
 }

 function handleKey(e:KeyboardEvent<HTMLTextAreaElement>){if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();submit();}}
 function selectPrompt(prompt:string){setDraft(prompt);input.current?.focus();}
 function resetTplForm(){
  setEditingId(null);setTplName("");setTplInstructions("");setTplOutput("auto");setTplCharts(true);setTplCompare(false);
 }
 function startEditTemplate(t:TemplateItem){
  setEditingId(t.id);setTplName(t.name);setTplInstructions(t.instructions);setTplOutput(t.defaultOutput);setTplCharts(t.includeCharts);setTplCompare(t.deepCompare);
 }
 async function saveTemplate(e:FormEvent){
  e.preventDefault();
  const name=tplName.trim();
  const instructions=tplInstructions.trim();
  if(!name||!instructions)return;
  const payload={...(editingId!==null?{id:editingId}:{}),name,instructions,defaultOutput:tplOutput,includeCharts:tplCharts,deepCompare:tplCompare};
  try{
   const res=await fetch('/api/ai-templates',{method:editingId!==null?'PUT':'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
   const data=await res.json();
   if(res.ok && data.template){
    if(editingId!==null){
     setTemplates(prev=>prev.map(t=>t.id===editingId?data.template:t));
    }else{
     setTemplates(prev=>[data.template,...prev]);
    }
    resetTplForm();
    return;
   }
  }catch{}
  if(editingId!==null){
   setTemplates(prev=>prev.map(t=>t.id===editingId?{...t,name,instructions,defaultOutput:tplOutput,includeCharts:tplCharts,deepCompare:tplCompare}:t));
  }else{
   setTemplates(prev=>[{id:Date.now(),name,instructions,defaultOutput:tplOutput,includeCharts:tplCharts,deepCompare:tplCompare},...prev]);
  }
  resetTplForm();
 }
 return <main className="assistant-page"><div className="assistant-backdrop" aria-hidden="true"/><div className="assistant-layout">
  <section className="assistant-intro" aria-label="Meet the assistant"><div className="assistant-eyebrow">YOUR BUSINESS COMPANION</div><h1>Meet <span className="echef-blink">EChef</span>,<br/>your AI partner<br/>for the numbers.</h1><ChefBot/></section>
  <section className="assistant-frame" aria-label="AI assistant chat"><div className="assistant-frame-head"><div className="assistant-head-left"><div className="assistant-avatar"><Icon name="spark"/></div><div><strong>Business Assistant</strong><span>Sales, inventory &amp; insights</span></div></div><div className="assistant-top-actions"><button type="button" className="assistant-new" onClick={()=>setTemplateOpen(true)}>+ Templates</button><button type="button" className="assistant-new" onClick={()=>{pending.current?.abort();pending.current=null;setBusy(false);followLatest.current=true;lastContext.current=null;setMessages([]);setDraft("");input.current?.focus()}}>+ New chat</button></div></div>
   <div className="assistant-content" ref={scrollArea} role="region" aria-label="Chat messages" tabIndex={0} onScroll={e=>{const el=e.currentTarget;followLatest.current=el.scrollHeight-el.scrollTop-el.clientHeight<80;}} aria-live="polite"><div className="assistant-message-row"><div className="assistant-message-avatar" aria-hidden="true">☺</div><div className="assistant-bubble">Hello! Ask about sales, top-selling items or sales by location. Results include all locations.</div></div>
   {messages.length===0?<><div className="assistant-ideas-title">START WITH AN IDEA</div><div className="assistant-suggestions">{suggestions.map(s=><button type="button" className="assistant-suggestion" key={s.title} onClick={()=>selectPrompt(s.prompt)}><span className="assistant-suggestion-icon"><Icon name={s.icon}/></span><span><strong>{s.title}</strong><span>{s.description}</span></span></button>)}</div></>:<div className="assistant-messages">{messages.map(m=><div className={`assistant-message-row ${m.role}`} key={m.id}>{m.role==='assistant'&&<div className="assistant-message-avatar" aria-hidden="true">☺</div>}<div className="assistant-answer"><div className="assistant-bubble">{m.text}</div>{m.charts&&m.charts.length>0&&<div id={`msg-charts-${m.id}`} className="dyn-charts-stack">{m.charts.map((c,idx)=><DynamicChart key={idx} chart={c}/>)}</div>}{m.table&&<DynamicTable table={m.table}/>}{m.role==='assistant'&&<div className="dyn-export-bar"><button type="button" onClick={()=>exportToPdf(m)}>PDF</button><button type="button" onClick={()=>exportToExcel(m)}>Excel</button>{m.charts&&m.charts.length>0&&<button type="button" onClick={()=>exportChartPng(m.id)}>Image (PNG)</button>}</div>}{m.facts&&m.facts.items&&m.facts.items.some(item=>item.value!==null&&item.value!==undefined||!!item.display)&&<div className="assistant-facts">{m.facts.chart&&m.facts.chart.points.length>1&&<BarChart points={m.facts.chart.points} format={m.facts.format}/>}<div className="assistant-fact-list">{m.facts.items.filter(item=>(item.value!==null&&item.value!==undefined)||!!item.display).map((item,i)=><div key={i}><span>{item.name}{item.code?` (${item.code})`:''}</span><span>{item.display??(m.facts?.format==='currency'?`LKR ${Number(item.value).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}`:m.facts?.format==='percent'?`${Number(item.value).toLocaleString(undefined,{maximumFractionDigits:2})}%`:Number(item.value).toLocaleString(undefined,{maximumFractionDigits:2}))}</span></div>)}</div>{m.facts.sections?.map((sec,i)=><div className="assistant-section" key={i}><h4>{sec.title}</h4>{sec.points.length>1&&<BarChart points={sec.points} format={sec.format}/>}{sec.points.length>0&&<div className="assistant-fact-list">{sec.points.map((pt,j)=><div key={j}><span>{pt.label}</span><span>{sec.format==='currency'?`LKR ${pt.value.toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})}`:sec.format==='percent'?`${pt.value.toLocaleString(undefined,{maximumFractionDigits:2})}%`:pt.value.toLocaleString(undefined,{maximumFractionDigits:2})}</span></div>)}</div>}{sec.rows?.map((r,j)=><p className="assistant-section-row" key={j}>{r}</p>)}</div>)}{m.facts.compare&&<p className="assistant-compare">{m.facts.compare.mode==='lastYear'?'Same period last year':m.facts.compare.mode==='lastMonth'?'Same days last month':'Previous period'} ({m.facts.compare.previousPeriod}): {m.facts.compare.previousValue===null?'No data':Number(m.facts.compare.previousValue).toLocaleString(undefined,{maximumFractionDigits:2})}{m.facts.compare.changePercent===null?'':` · Change ${m.facts.compare.changePercent>=0?'+':''}${m.facts.compare.changePercent.toFixed(1)}%`}</p>}</div>}</div></div>)}{busy&&<ChefBotLoader/>}</div>}</div>
   <div className="assistant-composer-area"><form className="assistant-composer" onSubmit={submit}><label className="assistant-sr-only" htmlFor="assistant-question">Ask a question</label><textarea id="assistant-question" ref={input} rows={1} maxLength={1000} value={draft} onChange={e=>setDraft(e.target.value)} onKeyDown={handleKey} placeholder="Ask anything about your business..."/><button type="submit" disabled={!draft.trim()||busy} aria-label="Send message"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg></button></form><div className="assistant-privacy">Sales analysis includes all locations.</div></div>
  </section></div>
  {templateOpen&&<div className="tpl-modal-backdrop" role="dialog" aria-modal="true" aria-label="AI Templates" onClick={e=>{if(e.target===e.currentTarget)setTemplateOpen(false)}}>
   <div className="tpl-modal">
    <div className="tpl-modal-head">
     <div><strong>AI Report Templates</strong><span>Define reusable report structures, charts &amp; export formats</span></div>
     <button type="button" className="tpl-close" onClick={()=>setTemplateOpen(false)} aria-label="Close">✕</button>
    </div>
    <div className="tpl-modal-body">
     <form className="tpl-form" onSubmit={saveTemplate}>
      <div className="tpl-field">
       <label htmlFor="tpl-name">Template Name</label>
       <input id="tpl-name" type="text" value={tplName} onChange={e=>setTplName(e.target.value)} placeholder="e.g. Today Sales" required/>
      </div>
      <div className="tpl-field">
       <label htmlFor="tpl-instructions">Prompt / Instructions (Tell the AI Agent anything you need)</label>
       <textarea id="tpl-instructions" rows={4} value={tplInstructions} onChange={e=>setTplInstructions(e.target.value)} placeholder="e.g. Compare today's sales with yesterday by branch, show a pie chart + bar chart, highlight top 5 items, and generate a PDF or Excel..." required/>
      </div>
      <div className="tpl-row">
       <div className="tpl-field">
        <label htmlFor="tpl-output">Default Output</label>
        <select id="tpl-output" value={tplOutput} onChange={e=>setTplOutput(e.target.value as TemplateItem["defaultOutput"])}>
         <option value="auto">Auto (AI Decides)</option>
         <option value="pdf">PDF Document</option>
         <option value="excel">Excel (.xlsx)</option>
         <option value="image">Chart / Infographic Image</option>
         <option value="chat">Chat View Only</option>
        </select>
       </div>
       <div className="tpl-field">
        <label>Quick Hints (Optional)</label>
        <div className="tpl-pills">
         <button type="button" className={`tpl-pill ${tplCharts?"active":""}`} onClick={()=>setTplCharts(v=>!v)}>Include Charts</button>
         <button type="button" className={`tpl-pill ${tplCompare?"active":""}`} onClick={()=>setTplCompare(v=>!v)}>Deep Comparison</button>
        </div>
       </div>
      </div>
      <div className="tpl-form-actions">
       <button type="submit" className="tpl-save-btn">{editingId!==null?"Update Template":"+ Save Template"}</button>
       {editingId!==null&&<button type="button" className="tpl-cancel-btn" onClick={resetTplForm}>Cancel Edit</button>}
      </div>
     </form>
     <div className="tpl-list-wrap">
      <div className="tpl-list-title">SAVED TEMPLATES ({templates.length})</div>
      <div className="tpl-list">
       {templates.map(t=>{
        const isExpanded=expandedId===t.id;
        return <div className={`tpl-card ${editingId===t.id?"editing":""}`} key={t.id}>
         <div className="tpl-card-top">
          <strong>{t.name}</strong>
          <div className="tpl-badges">
           <span>{t.defaultOutput.toUpperCase()}</span>
           {t.includeCharts&&<span>CHARTS</span>}
           {t.deepCompare&&<span>DEEP COMPARE</span>}
          </div>
         </div>
         <p className={isExpanded?"":"tpl-clamp"}>{t.instructions}</p>
         <div className="tpl-card-actions">
          <button type="button" onClick={()=>{setDraft(t.name);setTemplateOpen(false);input.current?.focus();}}>Use in Chat</button>
          <button type="button" className="tpl-sec" onClick={()=>setExpandedId(isExpanded?null:t.id)}>{isExpanded?"Hide Details":"View Details"}</button>
          <button type="button" className="tpl-sec" onClick={()=>startEditTemplate(t)}>Edit</button>
          <button type="button" className="tpl-del" onClick={async()=>{if(editingId===t.id)resetTplForm();setTemplates(prev=>prev.filter(x=>x.id!==t.id));fetch(`/api/ai-templates?id=${t.id}`,{method:'DELETE'}).catch(()=>{});}}>Delete</button>
         </div>
        </div>;
       })}
      </div>
     </div>
    </div>
   </div>
  </div>}
 </main>;
}
