"use client";

import { useState, useMemo, useEffect } from "react";
import {
  PieChart, Pie, Cell,
  BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip,
} from "recharts";

// ============================================================
// TYPES
// ============================================================
interface Txn {
  id: string;
  date: string;
  desc: string;
  amount: number;
  dir: "income" | "expense";
  scope: "personal" | "joint";
  major: string;
  minor?: string;
  owner: string;
  status: "confirmed" | "needs_review" | "excluded";
  confidence: number;
  memo?: string;
}

interface GoalItem {
  id: string;
  type: "budget" | "saving" | "debt_payoff" | "event_fund";
  title: string;
  target: number;
  current: number;
  scope: "total" | "joint" | "personal";
  period: string;
  category?: string;
  active: boolean;
}

interface RuleItem {
  id: string;
  keyword: string;
  major: string;
  minor?: string;
  scope: string;
  priority: number;
  active: boolean;
}

interface ReviewItem {
  tempId: string;
  date: string;
  description: string;
  amount: number;
  direction: string;
  major_category: string;
  minor_category?: string;
  expense_scope: string;
  confidence: number;
  isDuplicate: boolean;
  isSelected: boolean;
}

interface SheetState {
  type: string;
  data?: any;
}

// ============================================================
// CONSTANTS
// ============================================================
const CATEGORIES: Record<string, { icon: string; color: string; subs: string[] }> = {
  "식비": { icon: "🍽️", color: "#FF6B6B", subs: ["배달", "외식", "카페", "장보기", "간식"] },
  "교통": { icon: "🚌", color: "#4ECDC4", subs: ["대중교통", "택시", "주유", "주차"] },
  "주거": { icon: "🏠", color: "#45B7D1", subs: ["월세", "관리비", "수도/전기", "인터넷"] },
  "생활": { icon: "🛒", color: "#96CEB4", subs: ["마트", "편의점", "세탁", "미용"] },
  "쇼핑": { icon: "🛍️", color: "#FFEAA7", subs: ["의류", "가전", "온라인쇼핑", "선물"] },
  "의료": { icon: "🏥", color: "#DDA0DD", subs: ["병원", "약국", "건강검진"] },
  "취미": { icon: "🎮", color: "#98D8C8", subs: ["운동", "문화생활", "여행", "구독"] },
  "경조사": { icon: "💐", color: "#F7DC6F", subs: ["축의금", "조의금", "선물"] },
  "고정비": { icon: "📋", color: "#BB8FCE", subs: ["보험", "통신비", "구독료"] },
  "금융": { icon: "💰", color: "#85C1E9", subs: ["저축", "투자", "대출상환"] },
  "수입": { icon: "💵", color: "#82E0AA", subs: ["급여", "보너스", "용돈", "환급"] },
  "기타": { icon: "📦", color: "#AEB6BF", subs: ["기타지출", "미분류"] },
};

const KEYWORD_MAP: Record<string, { major: string; minor: string; scope?: string }> = {
  "배달의민족": { major: "식비", minor: "배달", scope: "joint" },
  "쿠팡이츠": { major: "식비", minor: "배달", scope: "joint" },
  "요기요": { major: "식비", minor: "배달", scope: "joint" },
  "스타벅스": { major: "식비", minor: "카페" },
  "투썸": { major: "식비", minor: "카페" },
  "이디야": { major: "식비", minor: "카페" },
  "맥도날드": { major: "식비", minor: "외식" },
  "GS25": { major: "생활", minor: "편의점" },
  "CU": { major: "생활", minor: "편의점" },
  "이마트": { major: "생활", minor: "마트", scope: "joint" },
  "홈플러스": { major: "생활", minor: "마트", scope: "joint" },
  "쿠팡": { major: "쇼핑", minor: "온라인쇼핑" },
  "카카오택시": { major: "교통", minor: "택시" },
  "넷플릭스": { major: "취미", minor: "구독", scope: "joint" },
  "올리브영": { major: "생활", minor: "미용" },
  "다이소": { major: "생활", minor: "마트" },
  "월세": { major: "주거", minor: "월세", scope: "joint" },
  "관리비": { major: "주거", minor: "관리비", scope: "joint" },
  "SKT": { major: "고정비", minor: "통신비" },
  "KT": { major: "고정비", minor: "통신비" },
};

// ============================================================
// UTILS
// ============================================================
function classify(desc: string) {
  const n = desc.toLowerCase();
  for (const [kw, m] of Object.entries(KEYWORD_MAP)) {
    if (n.includes(kw.toLowerCase())) return { ...m, confidence: 0.85 };
  }
  return { major: "기타", minor: "미분류", confidence: 0.2 };
}

function fmt(n: number): string {
  if (n >= 100000000) return `${(n / 100000000).toFixed(1)}억`;
  if (n >= 10000) return `${Math.round(n / 10000).toLocaleString()}만`;
  return n.toLocaleString();
}

function fmtFull(n: number): string {
  return n.toLocaleString() + "원";
}

const uid = () => Math.random().toString(36).slice(2, 10);

function getDaysInMonth(): number {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
}

function formatDateShort(d: string): string {
  const parts = d.split("-");
  return `${parseInt(parts[1])}/${parseInt(parts[2])}`;
}

function parseText(text: string): ReviewItem[] {
  const lines = text.split("\n").filter((l) => l.trim());
  const results: ReviewItem[] = [];
  const dateRe = /(\d{1,2}[\/\.\-]\d{1,2}(?:[\/\.\-]\d{2,4})?)/;
  const amountRe = /([0-9,]+)\s*원?/g;

  for (const line of lines) {
    const dateMatch = line.match(dateRe);
    const amounts: number[] = [];
    let m: RegExpExecArray | null;
    const re = new RegExp(amountRe.source, amountRe.flags);
    while ((m = re.exec(line)) !== null) {
      const v = parseInt(m[1].replace(/,/g, ""), 10);
      if (v > 0 && v < 100000000) amounts.push(v);
    }
    if (amounts.length === 0) continue;

    const now = new Date();
    let date = "";
    if (dateMatch) {
      const parts = dateMatch[1].split(/[\/\.\-]/);
      date = `${now.getFullYear()}-${parts[0].padStart(2, "0")}-${parts[1].padStart(2, "0")}`;
    } else {
      date = now.toISOString().split("T")[0];
    }

    let desc = line
      .replace(dateRe, "")
      .replace(/[0-9,]+\s*원?/g, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!desc) desc = "알 수 없는 사용처";

    results.push({
      tempId: uid(),
      date,
      description: desc,
      amount: amounts[0],
      direction: "expense",
      expense_scope: "personal",
      major_category: "기타",
      minor_category: undefined,
      confidence: 0,
      isDuplicate: false,
      isSelected: true,
    });
  }
  return results;
}

// ============================================================
// SETTINGS (localStorage)
// ============================================================
const SETTINGS_KEY = "duobudget_settings";

interface AppSettings {
  nameA: string;
  nameB: string;
  mode: "solo" | "couple";
  onboarded: boolean;
}

function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return { nameA: "", nameB: "", mode: "couple", onboarded: false };
}

function saveSettings(s: AppSettings) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch {}
}

// ============================================================
// ONBOARDING SCREEN
// ============================================================
function OnboardingScreen({ onDone }: { onDone: (s: AppSettings) => void }) {
  const [step, setStep] = useState(0);
  const [mode, setMode] = useState<"solo" | "couple">("couple");
  const [nameA, setNameA] = useState("");
  const [nameB, setNameB] = useState("");

  function handleDone() {
    const s: AppSettings = {
      nameA: nameA.trim() || "나",
      nameB: mode === "couple" ? (nameB.trim() || "파트너") : "",
      mode,
      onboarded: true,
    };
    saveSettings(s);
    onDone(s);
  }

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "32px 24px", background: "var(--bg)", maxWidth: 480, margin: "0 auto" }}>
      {step === 0 && (
        <>
          <div style={{ fontSize: "3rem", marginBottom: 16 }}>💕</div>
          <div style={{ fontSize: "1.5rem", fontWeight: 700, marginBottom: 8, textAlign: "center" }}>DuoBudget에 오신 걸 환영해요!</div>
          <div style={{ color: "var(--text2)", textAlign: "center", marginBottom: 40, lineHeight: 1.6 }}>카드 내역을 사진 한 장으로 자동 정리해드려요.<br/>먼저 사용 방식을 선택해주세요.</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 12, width: "100%" }}>
            <button onClick={() => setMode("couple")} style={{ padding: "20px 24px", borderRadius: 16, border: `2px solid ${mode === "couple" ? "var(--accent)" : "var(--border)"}`, background: mode === "couple" ? "var(--accent-light)" : "var(--card)", cursor: "pointer", textAlign: "left", transition: "all .2s" }}>
              <div style={{ fontWeight: 700, fontSize: "1rem" }}>💑 커플 / 파트너</div>
              <div style={{ fontSize: "0.8rem", color: "var(--text2)", marginTop: 4 }}>두 사람의 지출을 함께 관리해요</div>
            </button>
            <button onClick={() => setMode("solo")} style={{ padding: "20px 24px", borderRadius: 16, border: `2px solid ${mode === "solo" ? "var(--accent)" : "var(--border)"}`, background: mode === "solo" ? "var(--accent-light)" : "var(--card)", cursor: "pointer", textAlign: "left", transition: "all .2s" }}>
              <div style={{ fontWeight: 700, fontSize: "1rem" }}>🙋 혼자 사용</div>
              <div style={{ fontSize: "0.8rem", color: "var(--text2)", marginTop: 4 }}>나 혼자 지출을 관리해요</div>
            </button>
          </div>
          <button className="btn btn-primary btn-block" style={{ marginTop: 32 }} onClick={() => setStep(1)}>다음 →</button>
        </>
      )}
      {step === 1 && (
        <>
          <div style={{ fontSize: "3rem", marginBottom: 16 }}>👤</div>
          <div style={{ fontSize: "1.3rem", fontWeight: 700, marginBottom: 8 }}>이름을 입력해주세요</div>
          <div style={{ color: "var(--text2)", marginBottom: 32, textAlign: "center", lineHeight: 1.6 }}>거래 내역에 이름으로 표시돼요.<br/>나중에 설정에서 바꿀 수 있어요.</div>
          <div className="field" style={{ width: "100%" }}>
            <label className="field-label">내 이름 (또는 닉네임)</label>
            <input className="field-input" placeholder="예: 민수, 곰돌이, 나" value={nameA} onChange={(e) => setNameA(e.target.value)} autoFocus />
          </div>
          {mode === "couple" && (
            <div className="field" style={{ width: "100%", marginTop: 12 }}>
              <label className="field-label">파트너 이름</label>
              <input className="field-input" placeholder="예: 지은, 토끼, 여친" value={nameB} onChange={(e) => setNameB(e.target.value)} />
            </div>
          )}
          <div style={{ display: "flex", gap: 8, marginTop: 32, width: "100%" }}>
            <button className="btn btn-outline" style={{ flex: 1 }} onClick={() => setStep(0)}>← 이전</button>
            <button className="btn btn-primary" style={{ flex: 2 }} onClick={handleDone}>시작하기 🎉</button>
          </div>
        </>
      )}
    </div>
  );
}

// ============================================================
// SEED DATA
// ============================================================
const NOW = new Date();
const Y = NOW.getFullYear();
const M = NOW.getMonth();
const day = NOW.getDate();

function d(dd: number): string {
  return `${Y}-${String(M + 1).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
}

const SEED_TXN: Txn[] = [
  { id: uid(), date: d(1), desc: "급여 입금", amount: 3500000, dir: "income", scope: "personal", major: "수입", minor: "급여", owner: "A", status: "confirmed", confidence: 1 },
  { id: uid(), date: d(1), desc: "급여 입금", amount: 3200000, dir: "income", scope: "personal", major: "수입", minor: "급여", owner: "B", status: "confirmed", confidence: 1 },
  { id: uid(), date: d(1), desc: "월세 이체", amount: 800000, dir: "expense", scope: "joint", major: "주거", minor: "월세", owner: "A", status: "confirmed", confidence: 0.95 },
  { id: uid(), date: d(2), desc: "관리비", amount: 150000, dir: "expense", scope: "joint", major: "주거", minor: "관리비", owner: "A", status: "confirmed", confidence: 0.9 },
  { id: uid(), date: d(3), desc: "배달의민족 주문", amount: 32000, dir: "expense", scope: "joint", major: "식비", minor: "배달", owner: "B", status: "confirmed", confidence: 0.85 },
  { id: uid(), date: d(3), desc: "스타벅스 강남점", amount: 5500, dir: "expense", scope: "personal", major: "식비", minor: "카페", owner: "A", status: "confirmed", confidence: 0.85 },
  { id: uid(), date: d(4), desc: "GS25 편의점", amount: 3200, dir: "expense", scope: "personal", major: "생활", minor: "편의점", owner: "B", status: "confirmed", confidence: 0.85 },
  { id: uid(), date: d(5), desc: "이마트 장보기", amount: 87000, dir: "expense", scope: "joint", major: "생활", minor: "마트", owner: "A", status: "confirmed", confidence: 0.85 },
  { id: uid(), date: d(5), desc: "카카오택시", amount: 12500, dir: "expense", scope: "personal", major: "교통", minor: "택시", owner: "A", status: "confirmed", confidence: 0.85 },
  { id: uid(), date: d(6), desc: "넷플릭스 구독", amount: 17000, dir: "expense", scope: "joint", major: "취미", minor: "구독", owner: "B", status: "confirmed", confidence: 0.9 },
  { id: uid(), date: d(7), desc: "올리브영", amount: 23000, dir: "expense", scope: "personal", major: "생활", minor: "미용", owner: "B", status: "confirmed", confidence: 0.7 },
  { id: uid(), date: d(8), desc: "쿠팡 주문", amount: 45000, dir: "expense", scope: "personal", major: "쇼핑", minor: "온라인쇼핑", owner: "A", status: "confirmed", confidence: 0.7 },
  { id: uid(), date: d(9), desc: "외식 - 초밥집", amount: 56000, dir: "expense", scope: "joint", major: "식비", minor: "외식", owner: "B", status: "confirmed", confidence: 0.6 },
  { id: uid(), date: d(10), desc: "SKT 통신비", amount: 55000, dir: "expense", scope: "personal", major: "고정비", minor: "통신비", owner: "A", status: "confirmed", confidence: 0.9 },
  { id: uid(), date: d(10), desc: "KT 통신비", amount: 49000, dir: "expense", scope: "personal", major: "고정비", minor: "통신비", owner: "B", status: "confirmed", confidence: 0.9 },
  { id: uid(), date: d(11), desc: "다이소", amount: 8500, dir: "expense", scope: "joint", major: "생활", minor: "마트", owner: "A", status: "confirmed", confidence: 0.7 },
  { id: uid(), date: d(12), desc: "약국", amount: 12000, dir: "expense", scope: "personal", major: "의료", minor: "약국", owner: "B", status: "confirmed", confidence: 0.7 },
  { id: uid(), date: d(13), desc: "배달의민족 주문", amount: 28000, dir: "expense", scope: "joint", major: "식비", minor: "배달", owner: "A", status: "confirmed", confidence: 0.85 },
  { id: uid(), date: d(14), desc: "이디야커피", amount: 4000, dir: "expense", scope: "personal", major: "식비", minor: "카페", owner: "B", status: "confirmed", confidence: 0.85 },
  { id: uid(), date: d(15), desc: "대중교통 충전", amount: 50000, dir: "expense", scope: "personal", major: "교통", minor: "대중교통", owner: "A", status: "confirmed", confidence: 0.8 },
];

const SEED_GOALS: GoalItem[] = [
  { id: uid(), type: "budget", title: "이번 달 지출 한도", target: 4000000, current: 0, scope: "total", period: "monthly", active: true },
  { id: uid(), type: "budget", title: "공동 생활비 예산", target: 2000000, current: 0, scope: "joint", period: "monthly", active: true },
  { id: uid(), type: "saving", title: "신혼집 자금", target: 50000000, current: 21500000, scope: "total", period: "custom", active: true },
  { id: uid(), type: "debt_payoff", title: "마이너스 통장 상환", target: 10000000, current: 6800000, scope: "total", period: "custom", active: true },
  { id: uid(), type: "event_fund", title: "여행 자금", target: 3000000, current: 1200000, scope: "total", period: "custom", active: true },
  { id: uid(), type: "budget", title: "식비 예산", target: 600000, current: 0, scope: "total", period: "monthly", category: "식비", active: true },
];

const SEED_RULES: RuleItem[] = [
  { id: uid(), keyword: "배달의민족", major: "식비", minor: "배달", scope: "joint", priority: 10, active: true },
  { id: uid(), keyword: "스타벅스", major: "식비", minor: "카페", scope: "personal", priority: 8, active: true },
  { id: uid(), keyword: "이마트", major: "생활", minor: "마트", scope: "joint", priority: 9, active: true },
  { id: uid(), keyword: "월세", major: "주거", minor: "월세", scope: "joint", priority: 10, active: true },
];

// ============================================================
// MAIN APP
// ============================================================
export default function DuoBudgetApp() {
  const [page, setPage] = useState("dashboard");
  const [transactions, setTransactions] = useState<Txn[]>(SEED_TXN);
  const [goals, setGoals] = useState<GoalItem[]>(SEED_GOALS);
  const [rules, setRules] = useState<RuleItem[]>(SEED_RULES);
  const [scopeTab, setScopeTab] = useState("total");
  const [sheet, setSheet] = useState<SheetState | null>(null);
  const [reviewItems, setReviewItems] = useState<ReviewItem[]>([]);
  const [selectedTxn, setSelectedTxn] = useState<any>(null);
  const [settings, setSettings] = useState<AppSettings>({ nameA: "", nameB: "", mode: "couple", onboarded: false });

  useEffect(() => {
    setSettings(loadSettings());
  }, []);

  function handleOnboardDone(s: AppSettings) {
    setSettings(s);
    setTransactions([]);
  }

  function handleSaveSettings(s: AppSettings) {
    saveSettings(s);
    setSettings(s);
  }

  const confirmed = transactions.filter((t) => t.status !== "excluded");
  const needsReview = transactions.filter((t) => t.status === "needs_review");

  if (!settings.onboarded) {
    return <OnboardingScreen onDone={handleOnboardDone} />;
  }

  return (
    <div className="app">
      {page === "dashboard" && (
        <DashboardPage
          transactions={confirmed}
          goals={goals}
          scopeTab={scopeTab}
          setScopeTab={setScopeTab}
          onViewAll={() => setPage("transactions")}
          onTxnClick={(t: Txn) => { setSelectedTxn(t); setSheet({ type: "txn-detail" }); }}
          settings={settings}
        />
      )}
      {page === "transactions" && (
        <TransactionsPage
          transactions={transactions}
          onAdd={() => setSheet({ type: "add-txn" })}
          onImport={() => setPage("import")}
          onTxnClick={(t: Txn) => { setSelectedTxn(t); setSheet({ type: "txn-edit" }); }}
          scopeTab={scopeTab}
          setScopeTab={setScopeTab}
          reviewCount={needsReview.length}
          onReview={() => setPage("review")}
        />
      )}
      {page === "import" && (
        <ImportPage
          onBack={() => setPage("transactions")}
          onParsed={(items: ReviewItem[]) => { setReviewItems(items); setPage("review"); }}
        />
      )}
      {page === "review" && (
        <ReviewPage
          items={reviewItems.length > 0 ? reviewItems : needsReview.map((t) => ({
            tempId: t.id, date: t.date, description: t.desc, amount: t.amount,
            direction: t.dir, major_category: t.major, minor_category: t.minor,
            expense_scope: t.scope, confidence: t.confidence, isDuplicate: false, isSelected: true,
          }))}
          onBack={() => { setReviewItems([]); setPage("transactions"); }}
          onConfirm={(items: ReviewItem[]) => {
            const newTxns: Txn[] = items.filter((i) => i.isSelected).map((i) => ({
              id: uid(), date: i.date, desc: i.description, amount: i.amount,
              dir: (i.direction || "expense") as "income" | "expense",
              scope: (i.expense_scope || "personal") as "personal" | "joint",
              major: i.major_category, minor: i.minor_category, owner: "A",
              status: "confirmed" as const, confidence: i.confidence,
            }));
            setTransactions((prev) => [...prev, ...newTxns]);
            setReviewItems([]);
            setPage("transactions");
          }}
          onAddRule={(r: any) => setRules((prev) => [...prev, { id: uid(), ...r, priority: 10, active: true }])}
        />
      )}
      {page === "goals" && (
        <GoalsPage
          goals={goals}
          transactions={confirmed}
          onAdd={() => setSheet({ type: "add-goal" })}
          onEdit={(g: GoalItem) => { setSelectedTxn(g); setSheet({ type: "edit-goal" }); }}
        />
      )}
      {page === "rules" && (
        <RulesPage
          rules={rules}
          onAdd={() => setSheet({ type: "add-rule" })}
          onDelete={(id: string) => setRules((prev) => prev.filter((r) => r.id !== id))}
          onToggle={(id: string) => setRules((prev) => prev.map((r) => r.id === id ? { ...r, active: !r.active } : r))}
          settings={settings}
          onSaveSettings={handleSaveSettings}
        />
      )}
      {page === "reports" && (
        <ReportsPage transactions={confirmed} goals={goals} />
      )}

      {/* Bottom Nav */}
      <nav className="bottom-nav">
        {[
          { key: "dashboard", icon: "📊", label: "홈" },
          { key: "transactions", icon: "💳", label: "거래" },
          { key: "goals", icon: "🎯", label: "목표" },
          { key: "reports", icon: "📈", label: "리포트" },
          { key: "rules", icon: "⚙️", label: "설정" },
        ].map((nav) => (
          <button key={nav.key} className={`nav-item ${page === nav.key ? "active" : ""}`}
            onClick={() => setPage(nav.key)}>
            <span className="nav-icon">{nav.icon}</span>
            <span className="nav-label">{nav.label}</span>
          </button>
        ))}
      </nav>

      {/* Bottom Sheets */}
      {sheet && (
        <>
          <div className="sheet-overlay" onClick={() => setSheet(null)} />
          <div className="sheet">
            <div className="sheet-handle" />
            {sheet.type === "add-txn" && (
              <AddTransactionSheet
                onClose={() => setSheet(null)}
                onSave={(t: any) => { setTransactions((prev) => [...prev, { id: uid(), ...t, status: "confirmed" as const, confidence: 1 }]); setSheet(null); }}
              />
            )}
            {sheet.type === "txn-detail" && selectedTxn && (
              <TxnDetailSheet txn={selectedTxn} onClose={() => setSheet(null)} />
            )}
            {sheet.type === "txn-edit" && selectedTxn && (
              <TxnEditSheet
                txn={selectedTxn}
                onClose={() => setSheet(null)}
                onSave={(updated: any) => {
                  setTransactions((prev) => prev.map((t) => t.id === updated.id ? { ...t, ...updated } : t));
                  setSheet(null);
                }}
                onExclude={(id: string) => {
                  setTransactions((prev) => prev.map((t) => t.id === id ? { ...t, status: "excluded" as const } : t));
                  setSheet(null);
                }}
                onAddRule={(r: any) => setRules((prev) => [...prev, { id: uid(), ...r, priority: 10, active: true }])}
              />
            )}
            {sheet.type === "add-goal" && (
              <AddGoalSheet
                onClose={() => setSheet(null)}
                onSave={(g: any) => { setGoals((prev) => [...prev, { id: uid(), ...g }]); setSheet(null); }}
              />
            )}
            {sheet.type === "edit-goal" && selectedTxn && (
              <EditGoalSheet
                goal={selectedTxn}
                onClose={() => setSheet(null)}
                onSave={(g: GoalItem) => { setGoals((prev) => prev.map((gg) => gg.id === g.id ? g : gg)); setSheet(null); }}
                onDelete={(id: string) => { setGoals((prev) => prev.filter((g) => g.id !== id)); setSheet(null); }}
              />
            )}
            {sheet.type === "add-rule" && (
              <AddRuleSheet
                onClose={() => setSheet(null)}
                onSave={(r: any) => { setRules((prev) => [...prev, { id: uid(), ...r, priority: 10, active: true }]); setSheet(null); }}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
}

// ============================================================
// DASHBOARD
// ============================================================
function DashboardPage({ transactions, goals, scopeTab, setScopeTab, onViewAll, onTxnClick, settings }: any) {
  const filtered = useMemo(() => {
    if (scopeTab === "total") return transactions;
    return transactions.filter((t: Txn) => t.scope === scopeTab || t.dir === "income");
  }, [transactions, scopeTab]);

  const income = filtered.filter((t: Txn) => t.dir === "income").reduce((s: number, t: Txn) => s + t.amount, 0);
  const expense = filtered.filter((t: Txn) => t.dir === "expense").reduce((s: number, t: Txn) => s + t.amount, 0);
  const net = income - expense;
  const jointExp = transactions.filter((t: Txn) => t.dir === "expense" && t.scope === "joint").reduce((s: number, t: Txn) => s + t.amount, 0);

  const totalBudget = goals.find((g: GoalItem) => g.type === "budget" && g.scope === "total" && !g.category);
  const budgetPercent = totalBudget ? Math.round((expense / totalBudget.target) * 100) : 0;

  const catBreakdown = useMemo(() => {
    const map: Record<string, number> = {};
    filtered.filter((t: Txn) => t.dir === "expense").forEach((t: Txn) => { map[t.major] = (map[t.major] || 0) + t.amount; });
    return Object.entries(map)
      .map(([cat, amt]) => ({ name: cat, value: amt, color: CATEGORIES[cat]?.color || "#AEB6BF" }))
      .sort((a, b) => b.value - a.value);
  }, [filtered]);

  const monthlyTrend = useMemo(() => {
    const result = [];
    for (let i = 3; i >= 1; i--) {
      const d = new Date(Y, M - i, 1);
      const y = d.getFullYear();
      const m = d.getMonth();
      const prefix = `${y}-${String(m + 1).padStart(2, "0")}`;
      const monthTxns = transactions.filter((t: Txn) => t.date.startsWith(prefix) && t.status !== "excluded");
      const inc = monthTxns.filter((t: Txn) => t.dir === "income").reduce((s: number, t: Txn) => s + t.amount, 0);
      const exp = monthTxns.filter((t: Txn) => t.dir === "expense").reduce((s: number, t: Txn) => s + t.amount, 0);
      if (inc > 0 || exp > 0) {
        result.push({ month: `${m + 1}월`, income: inc, expense: exp });
      }
    }
    result.push({ month: "이번달", income, expense });
    return result;
  }, [transactions, income, expense]);

  const recentTxns = [...filtered].filter((t: Txn) => t.dir === "expense").sort((a: Txn, b: Txn) => b.date.localeCompare(a.date)).slice(0, 5);

  const warnings: { category: string; spent: number; target: number }[] = [];
  goals.filter((g: GoalItem) => g.type === "budget" && g.category && g.active).forEach((g: GoalItem) => {
    const spent = filtered.filter((t: Txn) => t.dir === "expense" && t.major === g.category).reduce((s: number, t: Txn) => s + t.amount, 0);
    if (spent > g.target * 0.8) warnings.push({ category: g.category!, spent, target: g.target });
  });

  return (
    <div className="page fade-in">
      <div className="page-header">
        <div>
          <div className="page-title">DuoBudget 💕</div>
          <div className="page-subtitle">{Y}년 {M + 1}월 · {settings?.nameA || "나"}{settings?.mode === "couple" && settings?.nameB ? ` & ${settings.nameB}` : ""}</div>
        </div>
        <div style={{ fontSize: "0.75rem", color: "var(--text3)" }}>{M + 1}/{day}일 기준</div>
      </div>

      <div className="tab-bar">
        {["total", "joint", "personal"].map((t) => (
          <button key={t} className={`tab-item ${scopeTab === t ? "active" : ""}`} onClick={() => setScopeTab(t)}>
            {t === "total" ? "전체" : t === "joint" ? "공동" : "개인"}
          </button>
        ))}
      </div>

      <div className="card card-accent" style={{ marginBottom: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
          <div>
            <div className="card-label">순 잉여금</div>
            <div className="card-value" style={{ fontSize: "1.8rem" }}>
              {net >= 0 ? "+" : ""}{fmt(net)}원
            </div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div className="card-label">목표 대비</div>
            <div style={{ fontSize: "1.5rem", fontWeight: 700, fontFamily: "DM Sans" }}>{budgetPercent}%</div>
          </div>
        </div>
        <div className="progress-wrap">
          <div className="progress-bg" style={{ background: "rgba(255,255,255,0.2)" }}>
            <div className="progress-fill" style={{
              width: `${Math.min(budgetPercent, 100)}%`,
              background: budgetPercent > 90 ? "#FF6B6B" : budgetPercent > 70 ? "#FFEAA7" : "rgba(255,255,255,0.7)",
            }} />
          </div>
        </div>
      </div>

      <div className="summary-grid">
        <div className="card card-sm">
          <div className="card-label">수입</div>
          <div className="card-value card-value-sm" style={{ color: "var(--income)" }}>+{fmt(income)}</div>
        </div>
        <div className="card card-sm">
          <div className="card-label">지출</div>
          <div className="card-value card-value-sm" style={{ color: "var(--danger)" }}>-{fmt(expense)}</div>
        </div>
        <div className="card card-sm">
          <div className="card-label">공동 지출</div>
          <div className="card-value card-value-sm" style={{ color: "var(--joint)" }}>{fmt(jointExp)}</div>
        </div>
        <div className="card card-sm">
          <div className="card-label">월말 예상</div>
          <div className="card-value card-value-sm">{fmt(Math.round(expense / Math.max(day, 1) * getDaysInMonth()))}</div>
          <div className={`card-delta ${expense / Math.max(day, 1) * getDaysInMonth() > (totalBudget?.target || Infinity) ? "up" : "down"}`}>
            {expense / Math.max(day, 1) * getDaysInMonth() > (totalBudget?.target || Infinity) ? "⚠️ 초과 예상" : "✓ 목표 내"}
          </div>
        </div>
      </div>

      {warnings.length > 0 && (
        <div className="card" style={{ background: "var(--warning-light)", borderColor: "var(--warning)" }}>
          <div style={{ fontSize: "0.82rem", fontWeight: 600, marginBottom: 6 }}>⚠️ 예산 주의</div>
          {warnings.map((w, i) => (
            <div key={i} style={{ fontSize: "0.78rem", color: "var(--text2)", marginBottom: 2 }}>
              {CATEGORIES[w.category]?.icon} {w.category}: {fmtFull(w.spent)} / {fmtFull(w.target)} ({Math.round(w.spent / w.target * 100)}%)
            </div>
          ))}
        </div>
      )}

      <div className="section-header"><span className="section-title">카테고리별 지출</span></div>
      <div className="card" style={{ padding: "12px 8px" }}>
        <div style={{ display: "flex", alignItems: "center" }}>
          <ResponsiveContainer width="45%" height={140}>
            <PieChart><Pie data={catBreakdown} cx="50%" cy="50%" innerRadius={35} outerRadius={60} dataKey="value" stroke="none">
              {catBreakdown.map((e: any, i: number) => <Cell key={i} fill={e.color} />)}
            </Pie></PieChart>
          </ResponsiveContainer>
          <div style={{ flex: 1, paddingLeft: 8 }}>
            {catBreakdown.slice(0, 5).map((c: any, i: number) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}>
                <div style={{ width: 8, height: 8, borderRadius: 2, background: c.color, flexShrink: 0 }} />
                <span style={{ fontSize: "0.75rem", flex: 1 }}>{CATEGORIES[c.name]?.icon} {c.name}</span>
                <span style={{ fontSize: "0.75rem", fontWeight: 600, fontFamily: "DM Sans" }}>{fmt(c.value)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="section-header" style={{ marginTop: 4 }}><span className="section-title">월별 추세</span></div>
      <div className="card" style={{ padding: "12px 4px 4px" }}>
        <ResponsiveContainer width="100%" height={160}>
          <BarChart data={monthlyTrend} barGap={2}>
            <XAxis dataKey="month" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
            <YAxis hide />
            <Tooltip formatter={(v: number) => fmtFull(v)} />
            <Bar dataKey="income" fill="var(--income)" radius={[4, 4, 0, 0]} barSize={20} name="수입" />
            <Bar dataKey="expense" fill="#FF6B6B" radius={[4, 4, 0, 0]} barSize={20} name="지출" />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="section-header" style={{ marginTop: 4 }}>
        <span className="section-title">목표 현황</span>
      </div>
      {goals.filter((g: GoalItem) => g.active && g.type !== "budget").slice(0, 3).map((g: GoalItem) => {
        const pct = Math.round((g.current / g.target) * 100);
        return (
          <div key={g.id} className="card card-sm goal-card">
            <div className="goal-title">{g.title}</div>
            <div className="goal-amounts">
              <span className="goal-amount"><strong>{fmt(g.current)}</strong> / {fmt(g.target)}</span>
              <span className="goal-amount" style={{ color: "var(--accent)", fontWeight: 600 }}>{pct}%</span>
            </div>
            <div className="progress-wrap">
              <div className="progress-bg"><div className="progress-fill" style={{ width: `${Math.min(pct, 100)}%`, background: "var(--accent)" }} /></div>
            </div>
          </div>
        );
      })}

      <div className="section-header" style={{ marginTop: 4 }}>
        <span className="section-title">최근 거래</span>
        <button className="section-link" onClick={onViewAll}>전체보기 →</button>
      </div>
      <div className="card" style={{ padding: "4px 14px" }}>
        {recentTxns.map((t: Txn) => (
          <div key={t.id} className="txn-item" onClick={() => onTxnClick(t)}>
            <div className="txn-icon" style={{ background: (CATEGORIES[t.major]?.color || "#AEB6BF") + "18" }}>{CATEGORIES[t.major]?.icon || "📦"}</div>
            <div className="txn-info">
              <div className="txn-desc">{t.desc}</div>
              <div className="txn-meta">
                <span>{formatDateShort(t.date)}</span>
                {t.scope === "joint" && <span className="badge badge-joint">공동</span>}
              </div>
            </div>
            <div className="txn-amount"><div className="txn-amount-value expense">-{fmtFull(t.amount)}</div></div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ============================================================
// TRANSACTIONS PAGE
// ============================================================
function TransactionsPage({ transactions, onAdd, onImport, onTxnClick, scopeTab, setScopeTab, reviewCount, onReview }: any) {
  const [searchTerm, setSearchTerm] = useState("");
  const [showExcluded, setShowExcluded] = useState(false);

  const filtered = useMemo(() => {
    let list = transactions;
    if (!showExcluded) list = list.filter((t: Txn) => t.status !== "excluded");
    if (scopeTab !== "total") list = list.filter((t: Txn) => t.scope === scopeTab || t.dir === "income");
    if (searchTerm) { const s = searchTerm.toLowerCase(); list = list.filter((t: Txn) => t.desc.toLowerCase().includes(s) || t.major.includes(s)); }
    return list.sort((a: Txn, b: Txn) => b.date.localeCompare(a.date));
  }, [transactions, scopeTab, searchTerm, showExcluded]);

  const grouped = useMemo(() => {
    const map: Record<string, Txn[]> = {};
    filtered.forEach((t: Txn) => { if (!map[t.date]) map[t.date] = []; map[t.date].push(t); });
    return Object.entries(map).sort(([a], [b]) => b.localeCompare(a));
  }, [filtered]);

  const totalExpense = filtered.filter((t: Txn) => t.dir === "expense").reduce((s: number, t: Txn) => s + t.amount, 0);

  return (
    <div className="page fade-in">
      <div className="page-header">
        <div className="page-title">거래 내역</div>
        <div style={{ display: "flex", gap: 6 }}>
          <button className="btn btn-sm btn-outline" onClick={onImport}>📥 가져오기</button>
        </div>
      </div>

      {reviewCount > 0 && (
        <div className="card" style={{ background: "var(--warning-light)", borderColor: "var(--warning)", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "space-between" }} onClick={onReview}>
          <div>
            <div style={{ fontWeight: 600, fontSize: "0.88rem" }}>🔍 검토 필요 {reviewCount}건</div>
            <div style={{ fontSize: "0.75rem", color: "var(--text2)", marginTop: 2 }}>확인되지 않은 거래가 있습니다</div>
          </div>
          <span style={{ color: "var(--warning)", fontWeight: 700 }}>→</span>
        </div>
      )}

      <div className="tab-bar">
        {["total", "joint", "personal"].map((t) => (
          <button key={t} className={`tab-item ${scopeTab === t ? "active" : ""}`} onClick={() => setScopeTab(t)}>
            {t === "total" ? "전체" : t === "joint" ? "공동" : "개인"}
          </button>
        ))}
      </div>

      <input className="field-input" placeholder="검색 (사용처, 카테고리...)" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} style={{ marginBottom: 12 }} />

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
        <span style={{ fontSize: "0.78rem", color: "var(--text3)" }}>총 {filtered.length}건 · 지출 {fmtFull(totalExpense)}</span>
        <label style={{ fontSize: "0.72rem", color: "var(--text3)", display: "flex", alignItems: "center", gap: 4, cursor: "pointer" }}>
          <input type="checkbox" checked={showExcluded} onChange={(e) => setShowExcluded(e.target.checked)} /> 제외 포함
        </label>
      </div>

      {grouped.map(([date, txns]) => (
        <div key={date}>
          <div style={{ fontSize: "0.75rem", fontWeight: 600, color: "var(--text3)", padding: "8px 0 4px" }}>{formatDateShort(date)}</div>
          <div className="card" style={{ padding: "0 14px" }}>
            {(txns as Txn[]).map((t) => (
              <div key={t.id} className="txn-item" onClick={() => onTxnClick(t)} style={{ opacity: t.status === "excluded" ? 0.4 : 1 }}>
                <div className="txn-icon" style={{ background: (CATEGORIES[t.major]?.color || "#AEB6BF") + "18" }}>{CATEGORIES[t.major]?.icon || "📦"}</div>
                <div className="txn-info">
                  <div className="txn-desc">{t.desc}</div>
                  <div className="txn-meta">
                    <span>{t.major}{t.minor ? ` · ${t.minor}` : ""}</span>
                    {t.scope === "joint" && <span className="badge badge-joint">공동</span>}
                    {t.status === "needs_review" && <span className="badge badge-review">검토</span>}
                    {t.status === "excluded" && <span className="badge badge-excluded">제외</span>}
                  </div>
                </div>
                <div className="txn-amount">
                  <div className={`txn-amount-value ${t.dir}`}>{t.dir === "income" ? "+" : "-"}{fmtFull(t.amount)}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}

      <button className="btn-fab" onClick={onAdd}>+</button>
    </div>
  );
}

// ============================================================
// IMPORT PAGE
// ============================================================
function ImportPage({ onBack, onParsed }: any) {
  const [mode, setMode] = useState("paste");
  const [text, setText] = useState("");
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);

  const sampleText = `04/01 스타벅스 강남점 5,500원\n04/01 배달의민족 32,000원\n04/02 GS25 편의점 3,200원\n04/03 카카오택시 12,500원\n04/04 이마트 장보기 87,000원\n04/05 넷플릭스 구독 17,000원\n04/05 올리브영 23,000원`;

  function handleParse() {
    if (!text.trim()) return;
    setProcessing(true);
    setTimeout(() => {
      const items = parseText(text).map((item) => {
        const cls = classify(item.description);
        return { ...item, major_category: cls.major, minor_category: cls.minor, expense_scope: cls.scope || "personal", confidence: cls.confidence };
      });
      setProcessing(false);
      onParsed(items);
    }, 600);
  }

  function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImageMediaType(file.type || "image/jpeg");
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result as string;
      setImagePreview(dataUrl);
      // Extract raw base64 (strip "data:image/...;base64," prefix)
      const base64 = dataUrl.split(",")[1];
      setImageBase64(base64);
    };
    reader.readAsDataURL(file);
  }

  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [imageMediaType, setImageMediaType] = useState<string>("image/jpeg");
  const [ocrError, setOcrError] = useState<string | null>(null);

  async function handleImageParse() {
    if (!imageBase64) return;
    setProcessing(true);
    setOcrError(null);
    try {
      const response = await fetch("/api/ocr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageBase64, imageMediaType }),
      });
      const data = await response.json();
      if (data.error) throw new Error(data.error);
      const parsed: {date:string; description:string; amount:number; direction:string}[] = data.items || [];
      const now = new Date();
      const items = parsed.map((row) => {
        const parts = row.date.replace(/[.\-]/g, "/").split("/");
        const month = parts[0]?.padStart(2, "0") || String(now.getMonth()+1).padStart(2,"0");
        const dayPart = parts[1]?.padStart(2, "0") || String(now.getDate()).padStart(2,"0");
        const date = `${now.getFullYear()}-${month}-${dayPart}`;
        const cls = classify(row.description);
        return {
          tempId: uid(), date, description: row.description, amount: Number(row.amount),
          direction: row.direction || "expense",
          major_category: cls.major, minor_category: cls.minor,
          expense_scope: cls.scope || "personal", confidence: 0.85,
          isDuplicate: false, isSelected: true,
        };
      });
      setProcessing(false);
      onParsed(items);
    } catch (e: any) {
      setProcessing(false);
      setOcrError("이미지 분석 중 오류가 발생했어요. 다시 시도해주세요.");
    }
  }

  return (
    <div className="page fade-in">
      <div className="page-header">
        <button className="btn btn-sm btn-outline" onClick={onBack}>← 뒤로</button>
        <div className="page-title">거래 가져오기</div>
        <div style={{ width: 60 }} />
      </div>

      <div className="tab-bar">
        <button className={`tab-item ${mode === "paste" ? "active" : ""}`} onClick={() => setMode("paste")}>📝 텍스트</button>
        <button className={`tab-item ${mode === "image" ? "active" : ""}`} onClick={() => setMode("image")}>📷 이미지</button>
      </div>

      {mode === "paste" && (
        <>
          <div className="field">
            <label className="field-label">카드 사용내역을 붙여넣으세요</label>
            <textarea className="textarea" value={text} onChange={(e) => setText(e.target.value)} placeholder={`예시:\n04/01 스타벅스 5,500원\n04/02 배달의민족 32,000원`} style={{ minHeight: 200 }} />
          </div>
          <button className="btn btn-sm btn-outline" style={{ marginBottom: 12 }} onClick={() => setText(sampleText)}>📋 샘플 데이터 넣기</button>
          <button className="btn btn-primary btn-block" onClick={handleParse} disabled={!text.trim() || processing}>
            {processing ? "분석 중..." : `✨ ${text.split("\n").filter((l) => l.trim()).length}건 분석하기`}
          </button>
        </>
      )}

      {mode === "image" && (
        <>
          <div className="card" style={{ border: "2px dashed var(--border)", textAlign: "center", padding: 32, cursor: "pointer", position: "relative", overflow: "hidden" }}>
            {imagePreview ? (
              <img src={imagePreview} alt="preview" style={{ maxWidth: "100%", borderRadius: 8 }} />
            ) : (
              <>
                <div style={{ fontSize: "2.5rem", marginBottom: 8 }}>📸</div>
                <div style={{ fontSize: "0.88rem", fontWeight: 500 }}>카드 사용내역 캡처 이미지</div>
                <div style={{ fontSize: "0.75rem", color: "var(--text3)", marginTop: 4 }}>탭하여 업로드</div>
              </>
            )}
            <input type="file" accept="image/*" onChange={handleImageUpload} style={{ position: "absolute", inset: 0, opacity: 0, cursor: "pointer" }} />
          </div>
          {imagePreview && (
            <button className="btn btn-primary btn-block" style={{ marginTop: 12 }} onClick={handleImageParse} disabled={processing}>
              {processing ? "🔍 AI가 내역 읽는 중..." : "✨ AI로 내역 자동 추출하기"}
            </button>
          )}
          {ocrError && (
            <div style={{ marginTop: 8, padding: "10px 14px", borderRadius: 10, background: "var(--danger-light, #fff0f0)", color: "var(--danger)", fontSize: "0.8rem" }}>
              ⚠️ {ocrError}
            </div>
          )}
          <div className="card" style={{ marginTop: 16 }}>
            <div style={{ fontSize: "0.78rem", color: "var(--text2)", lineHeight: 1.6 }}>
              💡 <strong>팁:</strong> 카드사 앱 사용내역 화면을 캡처해서 업로드하면 AI가 날짜·금액·사용처를 자동으로 읽어와요.
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ============================================================
// REVIEW PAGE
// ============================================================
function ReviewPage({ items: initialItems, onBack, onConfirm, onAddRule }: any) {
  const [items, setItems] = useState<ReviewItem[]>(initialItems);
  const [selectAll, setSelectAll] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);

  function toggleSelect(id: string) { setItems((prev) => prev.map((i) => i.tempId === id ? { ...i, isSelected: !i.isSelected } : i)); }
  function toggleSelectAll() { const nv = !selectAll; setSelectAll(nv); setItems((prev) => prev.map((i) => ({ ...i, isSelected: nv }))); }
  function updateItem(id: string, updates: Partial<ReviewItem>) { setItems((prev) => prev.map((i) => i.tempId === id ? { ...i, ...updates } : i)); }
  function handleBulkScope(scope: string) { setItems((prev) => prev.map((i) => i.isSelected ? { ...i, expense_scope: scope } : i)); }

  const selectedCount = items.filter((i) => i.isSelected).length;
  const lowConfidence = items.filter((i) => i.confidence < 0.5).length;

  return (
    <div className="page fade-in">
      <div className="page-header">
        <button className="btn btn-sm btn-outline" onClick={onBack}>← 뒤로</button>
        <div className="page-title">검토하기</div>
        <div style={{ width: 60 }} />
      </div>

      <div className="card card-sm" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <span style={{ fontSize: "0.82rem", fontWeight: 600 }}>{items.length}건</span>
          <span style={{ fontSize: "0.75rem", color: "var(--text3)", marginLeft: 6 }}>{selectedCount}건 선택</span>
        </div>
        <button className="btn btn-sm btn-outline" onClick={toggleSelectAll}>{selectAll ? "전체 해제" : "전체 선택"}</button>
      </div>

      {lowConfidence > 0 && (
        <div style={{ fontSize: "0.75rem", color: "var(--warning)", margin: "8px 0", fontWeight: 500 }}>⚠️ {lowConfidence}건의 자동 분류 확신도가 낮습니다</div>
      )}

      {selectedCount > 1 && (
        <div className="card card-sm" style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          <span style={{ fontSize: "0.75rem", color: "var(--text3)", marginRight: 4 }}>일괄:</span>
          <button className="btn btn-sm btn-outline" onClick={() => handleBulkScope("joint")}>공동으로</button>
          <button className="btn btn-sm btn-outline" onClick={() => handleBulkScope("personal")}>개인으로</button>
        </div>
      )}

      {items.map((item) => (
        <div key={item.tempId} className={`review-item ${item.confidence < 0.5 ? "flagged" : ""} ${item.isDuplicate ? "duplicate" : ""} ${item.isSelected ? "selected" : ""}`}>
          <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
            <div className={`review-check ${item.isSelected ? "checked" : ""}`} onClick={() => toggleSelect(item.tempId)}>{item.isSelected && "✓"}</div>
            <div style={{ flex: 1 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div style={{ fontWeight: 600, fontSize: "0.88rem" }}>{item.description}</div>
                <div style={{ fontWeight: 700, fontFamily: "DM Sans", fontSize: "0.92rem" }}>{fmtFull(item.amount)}</div>
              </div>
              <div style={{ display: "flex", gap: 6, marginTop: 6, flexWrap: "wrap", alignItems: "center" }}>
                <span style={{ fontSize: "0.72rem", color: "var(--text3)" }}>{formatDateShort(item.date)}</span>
                <span className="badge badge-auto">{CATEGORIES[item.major_category]?.icon} {item.major_category}{item.minor_category ? ` · ${item.minor_category}` : ""}</span>
                <span className={`badge ${item.expense_scope === "joint" ? "badge-joint" : ""}`}>{item.expense_scope === "joint" ? "공동" : "개인"}</span>
                {item.confidence < 0.5 && <span className="badge badge-review">확인 필요</span>}
                {item.isDuplicate && <span className="badge badge-dup">중복 의심</span>}
              </div>

              {editingId === item.tempId ? (
                <div style={{ marginTop: 10, padding: 10, background: "var(--surface2)", borderRadius: 8 }}>
                  <div className="field-row" style={{ marginBottom: 6 }}>
                    <select className="field-input" value={item.major_category} onChange={(e) => updateItem(item.tempId, { major_category: e.target.value, minor_category: CATEGORIES[e.target.value]?.subs?.[0] })}>
                      {Object.keys(CATEGORIES).filter((c) => c !== "수입").map((c) => <option key={c} value={c}>{CATEGORIES[c].icon} {c}</option>)}
                    </select>
                    <select className="field-input" value={item.minor_category || ""} onChange={(e) => updateItem(item.tempId, { minor_category: e.target.value })}>
                      <option value="">소분류</option>
                      {(CATEGORIES[item.major_category]?.subs || []).map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </div>
                  <div className="field-row" style={{ marginBottom: 6 }}>
                    <select className="field-input" value={item.expense_scope} onChange={(e) => updateItem(item.tempId, { expense_scope: e.target.value })}>
                      <option value="personal">개인</option><option value="joint">공동</option>
                    </select>
                    <input className="field-input" type="number" value={item.amount} onChange={(e) => updateItem(item.tempId, { amount: parseInt(e.target.value) || 0 })} />
                  </div>
                  <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                    <button className="btn btn-sm btn-outline" onClick={() => { onAddRule({ keyword: item.description, major: item.major_category, minor: item.minor_category, scope: item.expense_scope }); }}>📌 규칙 저장</button>
                    <button className="btn btn-sm btn-primary" onClick={() => setEditingId(null)}>완료</button>
                  </div>
                </div>
              ) : (
                <button style={{ marginTop: 6, fontSize: "0.72rem", color: "var(--accent)", fontWeight: 600, background: "none", border: "none", cursor: "pointer" }} onClick={() => setEditingId(item.tempId)}>✏️ 수정</button>
              )}
            </div>
          </div>
        </div>
      ))}

      <div style={{ position: "sticky", bottom: 70, padding: "12px 0" }}>
        <button className="btn btn-primary btn-block" onClick={() => onConfirm(items)} disabled={selectedCount === 0}>✓ {selectedCount}건 확정 저장</button>
      </div>
    </div>
  );
}

// ============================================================
// GOALS PAGE
// ============================================================
function GoalsPage({ goals, transactions, onAdd, onEdit }: any) {
  const expense = transactions.filter((t: Txn) => t.dir === "expense");

  function getSpent(goal: GoalItem) {
    if (goal.type !== "budget") return goal.current;
    let list = expense;
    if (goal.scope === "joint") list = expense.filter((t: Txn) => t.scope === "joint");
    if (goal.scope === "personal") list = expense.filter((t: Txn) => t.scope === "personal");
    if (goal.category) list = list.filter((t: Txn) => t.major === goal.category);
    return list.reduce((s: number, t: Txn) => s + t.amount, 0);
  }

  const budgets = goals.filter((g: GoalItem) => g.type === "budget" && g.active);
  const savings = goals.filter((g: GoalItem) => g.type !== "budget" && g.active);

  return (
    <div className="page fade-in">
      <div className="page-header">
        <div className="page-title">목표 &amp; 예산</div>
        <button className="btn btn-sm btn-primary" onClick={onAdd}>+ 추가</button>
      </div>

      <div className="section-header"><span className="section-title">📊 월 예산</span></div>
      {budgets.map((g: GoalItem) => {
        const spent = getSpent(g);
        const pct = Math.round((spent / g.target) * 100);
        const over = spent > g.target;
        return (
          <div key={g.id} className="card card-sm" style={{ cursor: "pointer" }} onClick={() => onEdit(g)}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: "0.88rem" }}>{g.category ? `${CATEGORIES[g.category]?.icon || ""} ${g.category}` : g.title}</div>
                <div style={{ fontSize: "0.75rem", color: "var(--text3)", marginTop: 2 }}>{g.scope === "joint" ? "공동" : g.scope === "personal" ? "개인" : "전체"}</div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div style={{ fontWeight: 700, fontFamily: "DM Sans", color: over ? "var(--danger)" : "var(--text)" }}>{fmt(spent)} <span style={{ fontWeight: 400, color: "var(--text3)" }}>/ {fmt(g.target)}</span></div>
                <div style={{ fontSize: "0.72rem", color: over ? "var(--danger)" : "var(--income)", marginTop: 2 }}>{over ? `${fmtFull(spent - g.target)} 초과` : `${fmtFull(g.target - spent)} 남음`}</div>
              </div>
            </div>
            <div className="progress-wrap">
              <div className="progress-bg">
                <div className="progress-fill" style={{ width: `${Math.min(pct, 100)}%`, background: over ? "var(--danger)" : pct > 80 ? "var(--warning)" : "var(--accent)" }} />
              </div>
              <div className="progress-label">
                <span>{pct}% 사용</span>
                <span>월말 예상: {fmt(Math.round(spent / Math.max(day, 1) * getDaysInMonth()))}</span>
              </div>
            </div>
          </div>
        );
      })}

      <div className="section-header" style={{ marginTop: 8 }}><span className="section-title">🎯 목표 자금</span></div>
      {savings.map((g: GoalItem) => {
        const pct = Math.round((g.current / g.target) * 100);
        const typeLabel: Record<string, string> = { saving: "💰 저축", debt_payoff: "🏦 상환", event_fund: "🎉 이벤트" };
        return (
          <div key={g.id} className="card card-sm" style={{ cursor: "pointer" }} onClick={() => onEdit(g)}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: "0.88rem" }}>{g.title}</div>
                <div style={{ fontSize: "0.72rem", color: "var(--text3)", marginTop: 2 }}>{typeLabel[g.type] || ""}</div>
              </div>
              <div style={{ fontSize: "1.2rem", fontWeight: 700, color: "var(--accent)", fontFamily: "DM Sans" }}>{pct}%</div>
            </div>
            <div className="progress-wrap">
              <div className="progress-bg"><div className="progress-fill" style={{ width: `${Math.min(pct, 100)}%`, background: "var(--accent)" }} /></div>
              <div className="progress-label"><span>{fmt(g.current)}</span><span>{fmt(g.target)}</span></div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ============================================================
// RULES PAGE
// ============================================================
function RulesPage({ rules, onAdd, onDelete, onToggle, settings, onSaveSettings }: any) {
  const [editingNames, setEditingNames] = useState(false);
  const [nameA, setNameA] = useState(settings?.nameA || "");
  const [nameB, setNameB] = useState(settings?.nameB || "");
  const [mode, setMode] = useState<"solo"|"couple">(settings?.mode || "couple");

  function handleSaveNames() {
    onSaveSettings({ ...settings, nameA: nameA.trim() || "나", nameB: mode === "couple" ? (nameB.trim() || "파트너") : "", mode });
    setEditingNames(false);
  }

  return (
    <div className="page fade-in">
      <div className="page-header">
        <div className="page-title">설정</div>
      </div>

      {/* 프로필 설정 */}
      <div className="section-header"><span className="section-title">👤 프로필</span></div>
      <div className="card" style={{ marginBottom: 16 }}>
        {!editingNames ? (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <div style={{ fontWeight: 600 }}>{settings?.nameA || "나"}{settings?.mode === "couple" && settings?.nameB ? ` & ${settings.nameB}` : ""}</div>
              <div style={{ fontSize: "0.75rem", color: "var(--text3)", marginTop: 2 }}>{settings?.mode === "couple" ? "커플 모드" : "개인 모드"}</div>
            </div>
            <button className="btn btn-sm btn-outline" onClick={() => { setNameA(settings?.nameA || ""); setNameB(settings?.nameB || ""); setMode(settings?.mode || "couple"); setEditingNames(true); }}>수정</button>
          </div>
        ) : (
          <div>
            <div className="field">
              <label className="field-label">사용 방식</label>
              <div className="chip-group">
                <button className={`chip ${mode === "couple" ? "active" : ""}`} onClick={() => setMode("couple")}>💑 커플</button>
                <button className={`chip ${mode === "solo" ? "active" : ""}`} onClick={() => setMode("solo")}>🙋 혼자</button>
              </div>
            </div>
            <div className="field">
              <label className="field-label">내 이름</label>
              <input className="field-input" value={nameA} onChange={(e) => setNameA(e.target.value)} placeholder="예: 민수" />
            </div>
            {mode === "couple" && (
              <div className="field">
                <label className="field-label">파트너 이름</label>
                <input className="field-input" value={nameB} onChange={(e) => setNameB(e.target.value)} placeholder="예: 지은" />
              </div>
            )}
            <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
              <button className="btn btn-outline" style={{ flex: 1 }} onClick={() => setEditingNames(false)}>취소</button>
              <button className="btn btn-primary" style={{ flex: 2 }} onClick={handleSaveNames}>저장</button>
            </div>
          </div>
        )}
      </div>

      {/* 자동 분류 규칙 */}
      <div className="section-header">
        <span className="section-title">⚙️ 자동 분류 규칙</span>
        <button className="btn btn-sm btn-primary" onClick={onAdd}>+ 추가</button>
      </div>
      <div className="card" style={{ marginBottom: 16 }}>
        <div style={{ fontSize: "0.78rem", color: "var(--text2)", lineHeight: 1.6 }}>
          💡 사용처 키워드를 등록하면 거래를 자동으로 분류합니다.
        </div>
      </div>
      <div className="card" style={{ padding: "0 14px" }}>
        {rules.map((r: RuleItem) => (
          <div key={r.id} className="rule-item">
            <div style={{ flex: 1 }}>
              <div className="rule-keyword">&quot;{r.keyword}&quot;</div>
              <div className="rule-mapping">
                → {CATEGORIES[r.major]?.icon} {r.major}{r.minor ? ` · ${r.minor}` : ""}
                {r.scope && <span className={`badge ${r.scope === "joint" ? "badge-joint" : ""}`} style={{ marginLeft: 4 }}>{r.scope === "joint" ? "공동" : "개인"}</span>}
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <button className={`toggle ${r.active ? "on" : ""}`} onClick={() => onToggle(r.id)}><div className="toggle-knob" /></button>
              <button style={{ background: "none", border: "none", cursor: "pointer", fontSize: "0.88rem", color: "var(--danger)" }} onClick={() => onDelete(r.id)}>✕</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ============================================================
// REPORTS PAGE
// ============================================================
function ReportsPage({ transactions, goals }: any) {
  const expense = transactions.filter((t: Txn) => t.dir === "expense");
  const income = transactions.filter((t: Txn) => t.dir === "income").reduce((s: number, t: Txn) => s + t.amount, 0);
  const totalExp = expense.reduce((s: number, t: Txn) => s + t.amount, 0);
  const jointExp = expense.filter((t: Txn) => t.scope === "joint").reduce((s: number, t: Txn) => s + t.amount, 0);
  const personalExp = totalExp - jointExp;

  const catMap: Record<string, number> = {};
  expense.forEach((t: Txn) => { catMap[t.major] = (catMap[t.major] || 0) + t.amount; });
  const topCats = Object.entries(catMap).sort(([, a], [, b]) => b - a).slice(0, 5);
  const maxCatAmt = topCats[0]?.[1] || 1;

  const scopeData = [
    { name: "공동", value: jointExp, color: "#5B7FD1" },
    { name: "개인", value: personalExp, color: "#D17B5B" },
  ];

  const lastMonthPrefix = (() => { const d = new Date(Y, M - 1, 1); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`; })();
  const lastMonthExp = transactions.filter((t: Txn) => t.date.startsWith(lastMonthPrefix) && t.dir === "expense" && t.status !== "excluded").reduce((s: number, t: Txn) => s + t.amount, 0);
  const expDiff = totalExp - lastMonthExp;
  const expDiffPct = lastMonthExp > 0 ? Math.round((expDiff / lastMonthExp) * 100) : 0;

  const savingsGoals = goals.filter((g: GoalItem) => g.type !== "budget" && g.active);

  return (
    <div className="page fade-in">
      <div className="page-header">
        <div className="page-title">📈 월간 리포트</div>
        <span style={{ fontSize: "0.78rem", color: "var(--text3)" }}>{Y}년 {M + 1}월</span>
      </div>

      <div className="report-highlight">
        <div className="report-summary">
          이번 달 <strong style={{ color: "var(--income)" }}>{fmt(income)}원</strong>을 벌고<br />
          <strong style={{ color: "var(--danger)" }}>{fmt(totalExp)}원</strong>을 썼어요.<br />
          {income - totalExp > 0 ? <span style={{ color: "var(--accent)" }}>✨ {fmt(income - totalExp)}원 잘 아꼈어요!</span> : <span style={{ color: "var(--danger)" }}>⚠️ {fmt(totalExp - income)}원 초과 지출이에요</span>}
        </div>
      </div>

      <div className="report-block">
        <div className="report-block-title">🏆 가장 많이 쓴 카테고리</div>
        <div className="card" style={{ padding: "8px 14px" }}>
          {topCats.map(([cat, amt], i) => (
            <div key={cat} className="rank-item">
              <div className="rank-num">{i + 1}</div>
              <div className="rank-bar-bg">
                <div className="rank-bar-fill" style={{ width: `${Math.max((amt / maxCatAmt) * 100, 20)}%`, background: CATEGORIES[cat]?.color || "#AEB6BF" }}>
                  <span className="rank-bar-label">{CATEGORIES[cat]?.icon} {cat}</span>
                </div>
              </div>
              <div className="rank-amount">{fmt(amt)}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="report-block">
        <div className="report-block-title">👫 공동 vs 개인</div>
        <div className="card" style={{ display: "flex", alignItems: "center" }}>
          <ResponsiveContainer width="40%" height={120}>
            <PieChart><Pie data={scopeData} cx="50%" cy="50%" innerRadius={30} outerRadius={50} dataKey="value" stroke="none">
              {scopeData.map((e, i) => <Cell key={i} fill={e.color} />)}
            </Pie></PieChart>
          </ResponsiveContainer>
          <div style={{ flex: 1, paddingLeft: 12 }}>
            {scopeData.map((s, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                <div style={{ width: 10, height: 10, borderRadius: 3, background: s.color }} />
                <div>
                  <div style={{ fontSize: "0.82rem", fontWeight: 600 }}>{s.name}</div>
                  <div style={{ fontSize: "0.78rem", fontFamily: "DM Sans", color: "var(--text2)" }}>{fmtFull(s.value)} ({totalExp > 0 ? Math.round(s.value / totalExp * 100) : 0}%)</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="report-block">
        <div className="report-block-title">📊 지난달 대비</div>
        <div className="card card-sm">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: "0.85rem" }}>총 지출 변화</span>
            <span style={{ fontWeight: 700, fontFamily: "DM Sans", color: expDiff > 0 ? "var(--danger)" : "var(--income)" }}>
              {expDiff > 0 ? "▲" : "▼"} {fmt(Math.abs(expDiff))} ({Math.abs(expDiffPct)}%)
            </span>
          </div>
        </div>
      </div>

      {savingsGoals.length > 0 && (
        <div className="report-block">
          <div className="report-block-title">🎯 목표 자금</div>
          {savingsGoals.map((g: GoalItem) => {
            const pct = Math.round(g.current / g.target * 100);
            return (
              <div key={g.id} className="card card-sm">
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span style={{ fontWeight: 600, fontSize: "0.85rem" }}>{g.title}</span>
                  <span style={{ fontWeight: 700, fontFamily: "DM Sans", color: "var(--accent)" }}>{pct}%</span>
                </div>
                <div className="progress-wrap">
                  <div className="progress-bg"><div className="progress-fill" style={{ width: `${Math.min(pct, 100)}%`, background: "var(--accent)" }} /></div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="report-block">
        <div className="report-block-title">💡 추천 액션</div>
        <div className="card">
          <div style={{ fontSize: "0.82rem", lineHeight: 1.7 }}>
            <p>• 자동 분류 규칙을 추가하면 다음 달 정리가 더 쉬워져요</p>
            {expDiff > 0 && <p>• 지난달 대비 지출이 늘었어요. 불필요한 소비를 확인해보세요</p>}
            {jointExp > personalExp && <p>• 공동 지출 비중이 높아요. 분담 비율을 체크해보세요</p>}
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================
// BOTTOM SHEETS
// ============================================================
function AddTransactionSheet({ onClose, onSave }: any) {
  const [form, setForm] = useState({ date: new Date().toISOString().split("T")[0], desc: "", amount: "", dir: "expense", scope: "personal", major: "식비", minor: "", memo: "", owner: "A" });

  return (
    <>
      <div className="sheet-title">거래 직접 입력</div>
      <div className="field"><label className="field-label">날짜</label><input className="field-input" type="date" value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} /></div>
      <div className="field"><label className="field-label">사용처</label><input className="field-input" placeholder="예: 스타벅스 강남점" value={form.desc} onChange={(e) => setForm((f) => ({ ...f, desc: e.target.value }))} /></div>
      <div className="field"><label className="field-label">금액 (원)</label><input className="field-input" type="number" placeholder="0" value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} /></div>
      <div className="field">
        <label className="field-label">수입 / 지출</label>
        <div className="chip-group">
          <button className={`chip ${form.dir === "expense" ? "active" : ""}`} onClick={() => setForm((f) => ({ ...f, dir: "expense" }))}>지출</button>
          <button className={`chip ${form.dir === "income" ? "active" : ""}`} onClick={() => setForm((f) => ({ ...f, dir: "income" }))}>수입</button>
        </div>
      </div>
      <div className="field">
        <label className="field-label">개인 / 공동</label>
        <div className="chip-group">
          <button className={`chip ${form.scope === "personal" ? "active" : ""}`} onClick={() => setForm((f) => ({ ...f, scope: "personal" }))}>개인</button>
          <button className={`chip ${form.scope === "joint" ? "active" : ""}`} onClick={() => setForm((f) => ({ ...f, scope: "joint" }))}>공동</button>
        </div>
      </div>
      <div className="field-row">
        <div className="field"><label className="field-label">대분류</label>
          <select className="field-input" value={form.major} onChange={(e) => setForm((f) => ({ ...f, major: e.target.value, minor: "" }))}>
            {Object.keys(CATEGORIES).map((c) => <option key={c} value={c}>{CATEGORIES[c].icon} {c}</option>)}
          </select>
        </div>
        <div className="field"><label className="field-label">소분류</label>
          <select className="field-input" value={form.minor} onChange={(e) => setForm((f) => ({ ...f, minor: e.target.value }))}>
            <option value="">선택</option>
            {(CATEGORIES[form.major]?.subs || []).map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
        <button className="btn btn-outline" style={{ flex: 1 }} onClick={onClose}>취소</button>
        <button className="btn btn-primary" style={{ flex: 2 }} onClick={() => { if (form.desc && form.amount) onSave({ ...form, amount: parseInt(form.amount) }); }}>저장</button>
      </div>
    </>
  );
}

function TxnDetailSheet({ txn, onClose }: any) {
  return (
    <>
      <div className="sheet-title">거래 상세</div>
      <div style={{ textAlign: "center", marginBottom: 16 }}>
        <div style={{ fontSize: "2rem" }}>{CATEGORIES[txn.major]?.icon || "📦"}</div>
        <div style={{ fontSize: "1.4rem", fontWeight: 700, fontFamily: "DM Sans", marginTop: 4 }}>{txn.dir === "income" ? "+" : "-"}{fmtFull(txn.amount)}</div>
        <div style={{ fontSize: "0.88rem", color: "var(--text2)", marginTop: 4 }}>{txn.desc}</div>
      </div>
      <div className="card card-sm" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <div><span className="card-label">날짜</span><div style={{ fontWeight: 500 }}>{txn.date}</div></div>
        <div><span className="card-label">구분</span><div style={{ fontWeight: 500 }}>{txn.scope === "joint" ? "공동" : "개인"}</div></div>
        <div><span className="card-label">대분류</span><div style={{ fontWeight: 500 }}>{txn.major}</div></div>
        <div><span className="card-label">소분류</span><div style={{ fontWeight: 500 }}>{txn.minor || "-"}</div></div>
      </div>
      <button className="btn btn-outline btn-block" style={{ marginTop: 12 }} onClick={onClose}>닫기</button>
    </>
  );
}

function TxnEditSheet({ txn, onClose, onSave, onExclude, onAddRule }: any) {
  const [form, setForm] = useState({ date: txn.date, desc: txn.desc, amount: txn.amount, dir: txn.dir, scope: txn.scope, major: txn.major, minor: txn.minor || "", memo: txn.memo || "" });
  const [saveRule, setSaveRule] = useState(false);

  return (
    <>
      <div className="sheet-title">거래 수정</div>
      <div className="field"><label className="field-label">사용처</label><input className="field-input" value={form.desc} onChange={(e) => setForm((f) => ({ ...f, desc: e.target.value }))} /></div>
      <div className="field"><label className="field-label">금액</label><input className="field-input" type="number" value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: parseInt(e.target.value) || 0 }))} /></div>
      <div className="field">
        <label className="field-label">개인 / 공동</label>
        <div className="chip-group">
          <button className={`chip ${form.scope === "personal" ? "active" : ""}`} onClick={() => setForm((f) => ({ ...f, scope: "personal" }))}>개인</button>
          <button className={`chip ${form.scope === "joint" ? "active" : ""}`} onClick={() => setForm((f) => ({ ...f, scope: "joint" }))}>공동</button>
        </div>
      </div>
      <div className="field-row">
        <div className="field"><label className="field-label">대분류</label>
          <select className="field-input" value={form.major} onChange={(e) => setForm((f) => ({ ...f, major: e.target.value, minor: "" }))}>
            {Object.keys(CATEGORIES).filter((c) => c !== "수입").map((c) => <option key={c} value={c}>{CATEGORIES[c].icon} {c}</option>)}
          </select>
        </div>
        <div className="field"><label className="field-label">소분류</label>
          <select className="field-input" value={form.minor} onChange={(e) => setForm((f) => ({ ...f, minor: e.target.value }))}>
            <option value="">선택</option>
            {(CATEGORIES[form.major]?.subs || []).map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
      </div>
      <label style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 0", cursor: "pointer" }}>
        <input type="checkbox" checked={saveRule} onChange={(e) => setSaveRule(e.target.checked)} />
        <span style={{ fontSize: "0.8rem" }}>📌 앞으로도 이렇게 분류</span>
      </label>
      <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
        <button className="btn btn-outline" onClick={() => onExclude(txn.id)} style={{ color: "var(--danger)" }}>제외</button>
        <button className="btn btn-outline" style={{ flex: 1 }} onClick={onClose}>취소</button>
        <button className="btn btn-primary" style={{ flex: 2 }} onClick={() => { if (saveRule) onAddRule({ keyword: form.desc, major: form.major, minor: form.minor, scope: form.scope }); onSave({ id: txn.id, ...form }); }}>저장</button>
      </div>
    </>
  );
}

function AddGoalSheet({ onClose, onSave }: any) {
  const [form, setForm] = useState({ type: "budget", title: "", target: "", scope: "total", period: "monthly", category: "", active: true, current: 0 });

  return (
    <>
      <div className="sheet-title">목표 추가</div>
      <div className="field"><label className="field-label">유형</label>
        <div className="chip-group">
          {([["budget", "📊 예산"], ["saving", "💰 저축"], ["debt_payoff", "🏦 상환"], ["event_fund", "🎉 이벤트"]] as const).map(([v, l]) => (
            <button key={v} className={`chip ${form.type === v ? "active" : ""}`} onClick={() => setForm((f) => ({ ...f, type: v }))}>{l}</button>
          ))}
        </div>
      </div>
      <div className="field"><label className="field-label">제목</label><input className="field-input" placeholder="예: 이번 달 지출 한도" value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} /></div>
      <div className="field"><label className="field-label">목표 금액 (원)</label><input className="field-input" type="number" placeholder="0" value={form.target} onChange={(e) => setForm((f) => ({ ...f, target: e.target.value }))} /></div>
      {form.type !== "budget" && <div className="field"><label className="field-label">현재 금액</label><input className="field-input" type="number" value={form.current} onChange={(e) => setForm((f) => ({ ...f, current: parseInt(e.target.value) || 0 }))} /></div>}
      <div className="field"><label className="field-label">범위</label>
        <div className="chip-group">
          {([["total", "전체"], ["joint", "공동"], ["personal", "개인"]] as const).map(([v, l]) => (
            <button key={v} className={`chip ${form.scope === v ? "active" : ""}`} onClick={() => setForm((f) => ({ ...f, scope: v }))}>{l}</button>
          ))}
        </div>
      </div>
      {form.type === "budget" && <div className="field"><label className="field-label">카테고리 (선택)</label>
        <select className="field-input" value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}>
          <option value="">전체 지출</option>
          {Object.keys(CATEGORIES).filter((c) => c !== "수입").map((c) => <option key={c} value={c}>{CATEGORIES[c].icon} {c}</option>)}
        </select>
      </div>}
      <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
        <button className="btn btn-outline" style={{ flex: 1 }} onClick={onClose}>취소</button>
        <button className="btn btn-primary" style={{ flex: 2 }} onClick={() => { if (form.title && form.target) onSave({ ...form, target: parseInt(form.target as string) }); }}>저장</button>
      </div>
    </>
  );
}

function EditGoalSheet({ goal, onClose, onSave, onDelete }: any) {
  const [form, setForm] = useState({ ...goal });
  return (
    <>
      <div className="sheet-title">목표 수정</div>
      <div className="field"><label className="field-label">제목</label><input className="field-input" value={form.title} onChange={(e) => setForm((f: any) => ({ ...f, title: e.target.value }))} /></div>
      <div className="field"><label className="field-label">목표 금액</label><input className="field-input" type="number" value={form.target} onChange={(e) => setForm((f: any) => ({ ...f, target: parseInt(e.target.value) || 0 }))} /></div>
      {form.type !== "budget" && <div className="field"><label className="field-label">현재 금액</label><input className="field-input" type="number" value={form.current} onChange={(e) => setForm((f: any) => ({ ...f, current: parseInt(e.target.value) || 0 }))} /></div>}
      <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
        <button className="btn btn-outline" style={{ color: "var(--danger)" }} onClick={() => onDelete(goal.id)}>삭제</button>
        <button className="btn btn-outline" style={{ flex: 1 }} onClick={onClose}>취소</button>
        <button className="btn btn-primary" style={{ flex: 2 }} onClick={() => onSave(form)}>저장</button>
      </div>
    </>
  );
}

function AddRuleSheet({ onClose, onSave }: any) {
  const [form, setForm] = useState({ keyword: "", major: "식비", minor: "", scope: "personal" });
  return (
    <>
      <div className="sheet-title">분류 규칙 추가</div>
      <div className="field"><label className="field-label">키워드</label><input className="field-input" placeholder="예: 배달의민족" value={form.keyword} onChange={(e) => setForm((f) => ({ ...f, keyword: e.target.value }))} /></div>
      <div className="field-row">
        <div className="field"><label className="field-label">대분류</label>
          <select className="field-input" value={form.major} onChange={(e) => setForm((f) => ({ ...f, major: e.target.value, minor: "" }))}>
            {Object.keys(CATEGORIES).filter((c) => c !== "수입").map((c) => <option key={c} value={c}>{CATEGORIES[c].icon} {c}</option>)}
          </select>
        </div>
        <div className="field"><label className="field-label">소분류</label>
          <select className="field-input" value={form.minor} onChange={(e) => setForm((f) => ({ ...f, minor: e.target.value }))}>
            <option value="">선택</option>
            {(CATEGORIES[form.major]?.subs || []).map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
      </div>
      <div className="field"><label className="field-label">기본 구분</label>
        <div className="chip-group">
          <button className={`chip ${form.scope === "personal" ? "active" : ""}`} onClick={() => setForm((f) => ({ ...f, scope: "personal" }))}>개인</button>
          <button className={`chip ${form.scope === "joint" ? "active" : ""}`} onClick={() => setForm((f) => ({ ...f, scope: "joint" }))}>공동</button>
        </div>
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
        <button className="btn btn-outline" style={{ flex: 1 }} onClick={onClose}>취소</button>
        <button className="btn btn-primary" style={{ flex: 2 }} onClick={() => { if (form.keyword) onSave(form); }}>저장</button>
      </div>
    </>
  );
}
