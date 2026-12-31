(self.webpackChunk_N_E=self.webpackChunk_N_E||[]).push([[4520],{953:(e,t,a)=>{"use strict";function o(e){let t=e.trim();if(!t||!/\b(?:database|schema|server logs?|db_\w*|sql(?:\s+server)?|dbo\.|tbl_[a-z0-9_]+|vw_[a-z0-9_]+|sp_[a-z0-9_]+|information_schema|encryption key|smtp configuration|actual (?:view )?columns|missing required columns|unable to map .{0,50}(?:view|columns)|txnnumbers|recon_txn_type)\b/i.test(t))return e;let a=/no (?:changes|data) (?:were |was )?(?:committed|saved)|nothing was saved/i.test(t)?" No changes were saved.":"";return/delete blocked|reference table.*missing/i.test(t)?"Unable to verify related records, so deletion was blocked. Please contact support.":/too long|exceeds.{0,30}(?:length|limit)/i.test(t)?"One of the entered values is too long. Please shorten it and try again."+a:/duplicate|duplicated/i.test(t)?"Duplicate records were found. Please contact support before continuing.":/email|smtp/i.test(t)?"Unable to send the email. Please try again or contact support."+a:/not configured|not connected|connection/i.test(t)?"The service is temporarily unavailable. Please try again or contact support."+a:/not found in database|unable to map|missing required columns|actual (?:view )?columns/i.test(t)?"Unable to load the requested information. Please contact support.":/confirm/i.test(t)?"Unable to confirm this document. Please try again or contact support."+a:/save|saved|committed|operation|failed/i.test(t)?"Unable to complete the request. Please try again or contact support."+a:"Unable to complete the request. Please contact support."}a.d(t,{w:()=>o})},27254:(e,t,a)=>{"use strict";a.d(t,{FeedbackPopupHost:()=>l,K:()=>d});var o=a(95155),n=a(12115),r=a(47650),i=a(953);let s="app-feedback-popup";function d(e,t){let[a,o]=(0,n.useState)(e);return[a,(0,n.useCallback)(e=>{if("string"==typeof e&&e.trim()&&!/generating PDF/i.test(e)){let a="status"===t?/unable|could not|failed|no tables|add at least|select a confirmed|locked|not connected/i.test(e)?"error":/already exists|only one|attach the downloaded|not attached automatically/i.test(e)?"info":"success":t;window.dispatchEvent(new CustomEvent(s,{detail:{message:e,kind:a}}))}o(e)},[t])]}function l(){let[e,t]=(0,n.useState)(null),a=(0,n.useRef)([]),d=(0,n.useRef)(!1),l=(0,n.useRef)(null),c=(0,n.useRef)(null);(0,n.useEffect)(()=>{let e=e=>{let o=e.detail;if(o?.message){if(d.current)return void a.current.push(o);d.current=!0,l.current=document.activeElement instanceof HTMLElement?document.activeElement:null,t(o)}};return window.addEventListener(s,e),()=>window.removeEventListener(s,e)},[]),(0,n.useEffect)(()=>{e&&c.current?.focus()},[e]);let u=()=>{let e=a.current.shift();e?t(e):(d.current=!1,t(null),l.current?.focus())};return!e||"u"<typeof document?null:(0,r.createPortal)((0,o.jsxs)("div",{className:"feedback-overlay",onKeyDown:e=>{"Escape"===e.key&&(e.preventDefault(),u()),"Tab"===e.key&&(e.preventDefault(),c.current?.focus())},children:[(0,o.jsxs)("div",{className:"feedback-dialog",role:"alertdialog","aria-modal":"true","aria-labelledby":"feedback-title","aria-describedby":"feedback-message",children:[(0,o.jsxs)("div",{className:"feedback-head",children:[(0,o.jsxs)("div",{children:[(0,o.jsx)("small",{children:"NOTIFICATION"}),(0,o.jsx)("h2",{id:"feedback-title",children:"error"===e.kind?"Unable to complete":"info"===e.kind?"Notice":"Success"})]}),(0,o.jsx)("button",{type:"button",className:"feedback-close",onClick:u,"aria-label":"Close",children:"\xd7"})]}),(0,o.jsxs)("div",{className:"feedback-body",children:[(0,o.jsx)("div",{className:"feedback-icon "+("error"===e.kind?"feedback-error":""),"aria-hidden":"true",children:"success"===e.kind?"✓":"!"}),(0,o.jsx)("p",{id:"feedback-message",children:(0,i.w)(e.message)})]}),(0,o.jsx)("div",{className:"feedback-actions",children:(0,o.jsx)("button",{ref:c,type:"button",onClick:u,children:"OK"})})]}),(0,o.jsx)("style",{children:".feedback-overlay{position:fixed;inset:0;z-index:11000;background:rgba(35,24,15,.56);display:flex;align-items:center;justify-content:center;padding:18px;box-sizing:border-box}.feedback-dialog{width:min(480px,100%);background:#fffdf9;border:1px solid #e3d3bd;border-radius:14px;box-shadow:0 24px 70px #2e1c1060;overflow:hidden;color:#45301d;font-family:Inter,system-ui,sans-serif}.feedback-head{background:linear-gradient(100deg,#45301d,#806047);color:white;padding:17px 20px;display:flex;justify-content:space-between;align-items:flex-start}.feedback-head small{font-size:10px;letter-spacing:1.1px;font-weight:800;color:#dbc8ad}.feedback-head h2{font-size:18px;margin:5px 0 0}.feedback-close{border:0;background:transparent;color:white;font-size:24px;line-height:1;cursor:pointer}.feedback-body{display:flex;gap:14px;align-items:flex-start;padding:24px 20px}.feedback-body p{line-height:1.6;margin:1px 0;white-space:pre-wrap;font-size:14px}.feedback-icon{width:34px;height:34px;flex:none;display:grid;place-items:center;border-radius:50%;background:#e8f3e7;color:#317548;font-size:18px;font-weight:800}.feedback-icon.feedback-error{background:#fff0ee;color:#a33535}.feedback-actions{display:flex;justify-content:flex-end;padding:13px 20px;background:#f8f1e8;border-top:1px solid #eee2d3}.feedback-actions button{border:1px solid #684830;border-radius:8px;padding:10px 18px;font-weight:700;color:white;background:#684830;cursor:pointer}.feedback-actions button:focus-visible,.feedback-close:focus-visible{outline:3px solid #c99a66;outline-offset:2px}"})]}),document.body)}},34926:(e,t,a)=>{Promise.resolve().then(a.bind(a,85825))},56472:(e,t,a)=>{"use strict";a.d(t,{A:()=>i});var o=a(95155),n=a(5772);let r=`
  @keyframes authLayoutCardIn {
    from { opacity: 0; transform: translateY(12px); }
    to { opacity: 1; transform: translateY(0); }
  }
  .auth-layout-root {
    position: relative; display: grid; min-height: 100vh; place-items: center;
    overflow: hidden; padding: clamp(18px, 5vw, 64px);
    background: #1b1109; color: #352719; font-family: Inter, Arial, sans-serif;
  }
  .auth-layout-background {
    position: fixed; inset: 0; z-index: 0; pointer-events: none;
    background: linear-gradient(160deg,rgba(24,14,7,.57),rgba(48,30,16,.42) 48%,rgba(20,12,6,.66)),url('/auth-bg.jpg') center/cover no-repeat;
  }
  .auth-layout-card {
    position: relative; z-index: 1; display: grid; width: min(1072px,100%);
    min-height: min(752px,calc(100vh - 48px)); grid-template-columns: 45% 55%;
    overflow: hidden; border: 1px solid rgba(228,214,191,.7); border-radius: 20px;
    background: #fff; box-shadow: 0 28px 80px rgba(12,7,3,.45);
    animation: authLayoutCardIn .45s cubic-bezier(.22,1,.36,1) both;
  }
  .auth-layout-brand-panel {
    display: flex; min-width: 0; flex-direction: column; justify-content: space-between;
    gap: 34px; padding: 36px 46px; background: #F9F6F2;
  }
  .auth-layout-brand-lockup { display: flex; min-width: 0; align-items: center; gap: 12px; color: #000; }
  .auth-layout-brand-lockup img { display: block; width: 76px; height: 44px; flex: 0 0 auto; object-fit: contain; }
  .auth-layout-brand-lockup span { color: #000; font-size: 16px; font-weight: 400; white-space: nowrap; }
  .auth-layout-brand-visual { width: 100%; aspect-ratio: 370 / 245; border-radius: 18px; background: url('/auth-bg.jpg') center 52% / cover no-repeat; box-shadow: 0 14px 28px rgba(57,39,22,.18); }
  .auth-layout-brand-caption { display: grid; gap: 7px; color: #43301F; }
  .auth-layout-brand-caption strong { font-size: 20px; font-weight: 800; letter-spacing: .04em; }
  .auth-layout-brand-caption span { color: #806B56; font-size: 14px; }
  .auth-layout-brand-caption i { width: 48px; height: 4px; margin-top: 13px; border-radius: 3px; background: #C29A66; }
  .auth-layout-form-panel { display: flex; min-width: 0; align-items: center; justify-content: center; padding: 62px 72px; background: #fff; }
  .auth-form-content { width: 100%; max-width: 442px; margin: auto; }
  .auth-form-heading { margin: 0 0 40px; }
  .auth-form-heading h1 { margin: 0; color: #302D2A; font-size: clamp(28px,3vw,34px); font-weight: 800; letter-spacing: -.035em; line-height: 1.15; }
  .auth-form-heading p { margin: 7px 0 0; color: #8A827A; font-size: 16px; }
  .auth-layout-root .auth-input { height: 52px !important; border-color: #D9DDE5 !important; border-radius: 8px !important; background: #fff !important; }
  .auth-layout-root .auth-input:focus { border-color: #8B6CCF !important; box-shadow: 0 0 0 2px rgba(139,108,207,.13) !important; }
  .auth-layout-root .auth-submit-btn { width: 205px !important; height: 58px !important; border-radius: 999px !important; background: #684830 !important; }
  .auth-layout-root .auth-forgot-link { color: #684830; }
  @media (max-width: 800px) {
    .auth-layout-root { min-height: 100svh; padding: 18px; overflow-y: auto; }
    .auth-layout-card { width: min(560px,100%); min-height: 0; grid-template-columns: 1fr; border-radius: 18px; }
    .auth-layout-brand-panel { gap: 0; padding: 17px 22px; }
    .auth-layout-brand-lockup img { width: 60px; height: 35px; }
    .auth-layout-brand-lockup span { font-size: 14px; }
    .auth-layout-brand-visual, .auth-layout-brand-caption { display: none; }
    .auth-layout-form-panel { padding: 30px 24px 34px; }
    .auth-form-heading { margin-bottom: 27px; }
  }
  @media (max-width: 420px) {
    .auth-layout-root { padding: 12px; }
    .auth-layout-form-panel { padding: 25px 18px 28px; }
    .auth-layout-brand-lockup img { width: 52px; height: 31px; }
    .auth-layout-brand-lockup span { font-size: 12px; }
  }
`;function i({children:e}){return(0,o.jsxs)("main",{className:"auth-layout-root",children:[(0,o.jsx)("style",{children:r}),(0,o.jsx)("div",{className:"auth-layout-background","aria-hidden":"true"}),(0,o.jsxs)("div",{className:"auth-layout-card",children:[(0,o.jsxs)("aside",{className:"auth-layout-brand-panel","aria-label":"Mila Mirissa branding",children:[(0,o.jsxs)("div",{className:"auth-layout-brand-lockup",children:[(0,o.jsx)(n.A,{src:"/echef-powered-by-v2.png",alt:"","aria-hidden":"true",width:76,height:44,priority:!0}),(0,o.jsx)("span",{children:"POWERED BY EChef."})]}),(0,o.jsx)("div",{className:"auth-layout-brand-visual",role:"img","aria-label":"Mila Mirissa restaurant by the coast"}),(0,o.jsxs)("div",{className:"auth-layout-brand-caption",children:[(0,o.jsx)("strong",{children:"MILA MIRISSA"}),(0,o.jsx)("span",{children:"Reports & Back Office"}),(0,o.jsx)("i",{"aria-hidden":"true"})]})]}),(0,o.jsx)("section",{className:"auth-layout-form-panel",children:e})]})]})}},85825:(e,t,a)=>{"use strict";a.d(t,{default:()=>c});var o=a(95155),n=a(27254),r=a(953),i=a(56472),s=a(12115),d=a(73321);let l=`
  @keyframes authBgDrift {
    0%   { transform: scale(1.03) translate3d(0, 0, 0); }
    50%  { transform: scale(1.08) translate3d(-1.2%, -0.8%, 0); }
    100% { transform: scale(1.03) translate3d(0, 0, 0); }
  }
  @keyframes authCardIn {
    from { opacity: 0; transform: translateY(14px); }
    to   { opacity: 1; transform: translateY(0); }
  }
  .auth-bg-photo {
    animation: authBgDrift 26s ease-in-out infinite;
    will-change: transform;
  }
  .auth-card {
    animation: authCardIn 0.45s cubic-bezier(0.22, 1, 0.36, 1) both;
  }
  .auth-input:focus {
    border-color: #684830 !important;
    box-shadow: 0 0 0 3px rgba(104, 72, 48, 0.14);
    background: #ffffff !important;
  }
  .auth-submit-btn:hover:not(:disabled) {
    filter: brightness(1.07);
    transform: translateY(-1px);
  }
  .auth-submit-btn:active:not(:disabled) {
    transform: translateY(0);
  }
`;function c(){let e=(0,d.useRouter)(),t=(0,d.useSearchParams)().get("next")||"/dashboard",[a,c]=(0,s.useState)(""),[u,p]=(0,s.useState)(""),[h,f]=(0,s.useState)(!1),[b,x]=(0,n.K)(null,"error"),[g,m]=(0,s.useState)(!1),y=async o=>{o.preventDefault(),x(null),m(!0);try{let o=await fetch("/api/auth/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({loginName:a,password:u})}),n=await o.json();n.success?(e.push(t),e.refresh()):(x(n.error||"Login failed"),m(!1))}catch{x("Login failed. Please try again."),m(!1)}},k={width:"100%",boxSizing:"border-box",height:46,border:"1px solid #DFCDBA",borderRadius:10,padding:"0 13px",fontSize:13.5,color:"#45301D",background:"#FCF7F3",outline:"none",fontFamily:"Inter, sans-serif",transition:"border-color 0.18s, box-shadow 0.18s, background 0.18s"};return(0,o.jsxs)(o.Fragment,{children:[(0,o.jsx)("style",{children:l}),(0,o.jsx)(i.A,{children:(0,o.jsxs)("div",{className:"auth-form-content",children:[(0,o.jsxs)("header",{className:"auth-form-heading",children:[(0,o.jsx)("h1",{children:"Welcome Back"}),(0,o.jsx)("p",{children:"Sign in to Reports & Back Office"})]}),b&&(0,o.jsx)("div",{style:{background:"#fef2f2",border:"1px solid #fecaca",color:"#b91c1c",fontSize:12.5,fontWeight:500,borderRadius:10,padding:"10px 13px",marginBottom:15},children:(0,r.w)(b)}),(0,o.jsxs)("form",{onSubmit:y,children:[(0,o.jsx)("label",{style:{display:"block",fontSize:11.5,fontWeight:700,color:"#6B543E",marginBottom:6},children:"Username"}),(0,o.jsx)("input",{className:"auth-input",value:a,onChange:e=>c(e.target.value),placeholder:"Enter your username",autoComplete:"username",autoFocus:!0,style:{...k,marginBottom:15}}),(0,o.jsx)("label",{style:{display:"block",fontSize:11.5,fontWeight:700,color:"#6B543E",marginBottom:6},children:"Password"}),(0,o.jsxs)("div",{style:{position:"relative",marginBottom:10},children:[(0,o.jsx)("input",{className:"auth-input",type:h?"text":"password",value:u,onChange:e=>p(e.target.value),placeholder:"Enter your password",autoComplete:"current-password",style:{...k,paddingRight:44}}),(0,o.jsx)("button",{type:"button",onClick:()=>f(e=>!e),style:{position:"absolute",right:9,top:"50%",transform:"translateY(-50%)",border:"none",background:"transparent",cursor:"pointer",color:"#6B543E",padding:4,display:"flex"},title:h?"Hide password":"Show password",children:h?(0,o.jsxs)("svg",{width:"17",height:"17",viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:"2",strokeLinecap:"round",strokeLinejoin:"round",children:[(0,o.jsx)("path",{d:"M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"}),(0,o.jsx)("path",{d:"M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"}),(0,o.jsx)("path",{d:"M14.12 14.12a3 3 0 1 1-4.24-4.24"}),(0,o.jsx)("line",{x1:"1",y1:"1",x2:"23",y2:"23"})]}):(0,o.jsxs)("svg",{width:"17",height:"17",viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:"2",strokeLinecap:"round",strokeLinejoin:"round",children:[(0,o.jsx)("path",{d:"M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"}),(0,o.jsx)("circle",{cx:"12",cy:"12",r:"3"})]})})]}),(0,o.jsx)("div",{style:{textAlign:"right",marginBottom:18},children:(0,o.jsx)("a",{href:"/login/forgot",style:{fontSize:12,fontWeight:600,color:"#684830",textDecoration:"none"},children:"Forgot password?"})}),(0,o.jsx)("button",{type:"submit",className:"auth-submit-btn",disabled:g||!a||!u,style:{width:"100%",height:48,border:"none",borderRadius:11,background:"linear-gradient(135deg, #45301D 0%, #684830 100%)",color:"#fff",fontSize:14,fontWeight:700,cursor:!g&&a&&u?"pointer":"default",opacity:!g&&a&&u?1:.6,fontFamily:"inherit",boxShadow:"0 8px 20px rgba(69, 48, 29, 0.28)",transition:"filter 0.18s, transform 0.15s, opacity 0.18s"},children:g?"Signing in...":"Sign In"})]})]})})]})}}},e=>{e.O(0,[600,8441,3794,7358],()=>e(e.s=34926)),_N_E=e.O()}]);