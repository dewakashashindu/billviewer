"use client";

import type { ReactNode } from "react";
import Image from "next/image";

const AUTH_LAYOUT_CSS = `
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
`;

export default function AuthSplitLayout({ children }: { children: ReactNode }) {
  return (
    <main className="auth-layout-root">
      <style>{AUTH_LAYOUT_CSS}</style>
      <div className="auth-layout-background" aria-hidden="true" />
      <div className="auth-layout-card">
        <aside className="auth-layout-brand-panel" aria-label="Mila Mirissa branding">
          <div className="auth-layout-brand-lockup">
            <Image src="/echef-powered-by-v2.png" alt="" aria-hidden="true" width={76} height={44} priority />
            <span>POWERED BY EChef.</span>
          </div>
          <div className="auth-layout-brand-visual" role="img" aria-label="Mila Mirissa restaurant by the coast" />
          <div className="auth-layout-brand-caption">
            <strong>MILA MIRISSA</strong>
            <span>Reports &amp; Back Office</span>
            <i aria-hidden="true" />
          </div>
        </aside>
        <section className="auth-layout-form-panel">{children}</section>
      </div>
    </main>
  );
}
