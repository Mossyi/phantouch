/**
 * ST Oaths, Binding Promises & Deals Ledger (Wave 24)
 *
 * 记录剧情中缔结的口头约定、书面契约、人情债务与禁忌血誓，
 * 按 @D3 注入生效中誓约与违约后果，让角色跨越数十轮依然铭记并追责彼此的承诺。
 */

export const TAVERN_CONTRACTS_LEDGER_STORAGE_KEY = 'ycy_tavern_contracts_ledger_v1';

export type OathKind = 'promise' | 'deal' | 'blood_oath';
export type OathStatus = 'active' | 'fulfilled' | 'broken';

export interface TavernOathEntry {
  id: string;
  kind: OathKind;
  parties: string;
  terms: string;
  penalty?: string;
  status: OathStatus;
  createdAt: number;
}

export interface TavernContractsLedgerState {
  enabled: boolean;
  oaths: TavernOathEntry[];
  injectDepth: number;
  updatedAt: number;
}

export const OATH_KIND_META: Record<OathKind, { label: string; emoji: string }> = {
  promise: { label: '口头约定', emoji: '🤝' },
  deal: { label: '利益契约', emoji: '📜' },
  blood_oath: { label: '禁忌誓约', emoji: '🩸' },
};

export const OATH_STATUS_META: Record<OathStatus, { label: string; badgeClass: string }> = {
  active: { label: '履行中', badgeClass: 'bg-indigo-100 text-indigo-800' },
  fulfilled: { label: '已兑现', badgeClass: 'bg-emerald-100 text-emerald-800' },
  broken: { label: '已违约', badgeClass: 'bg-rose-100 text-rose-800' },
};

export const createDefaultContractsLedgerState = (): TavernContractsLedgerState => ({
  enabled: false,
  oaths: [],
  injectDepth: 3,
  updatedAt: Date.now(),
});

export const addOathEntry = (
  state: TavernContractsLedgerState,
  terms: string,
  parties = '双方',
  kind: OathKind = 'promise',
  penalty = '',
): TavernContractsLedgerState => {
  const cleanTerms = String(terms || '').trim().slice(0, 180);
  if (!cleanTerms) return state;
  const entry: TavernOathEntry = {
    id: `oath_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    kind,
    parties: String(parties || '').trim().slice(0, 40) || '双方',
    terms: cleanTerms,
    penalty: String(penalty || '').trim().slice(0, 100) || undefined,
    status: 'active',
    createdAt: Date.now(),
  };
  return {
    ...state,
    enabled: true,
    oaths: [entry, ...state.oaths].slice(0, 30),
    updatedAt: Date.now(),
  };
};

export const setOathStatus = (
  state: TavernContractsLedgerState,
  id: string,
  status: OathStatus,
): TavernContractsLedgerState => ({
  ...state,
  oaths: state.oaths.map((o) => (o.id === id ? { ...o, status } : o)),
  updatedAt: Date.now(),
});

export const buildContractsLedgerPromptBlock = (state: TavernContractsLedgerState): string => {
  if (!state.enabled) return '';
  const active = state.oaths.filter((o) => o.status === 'active');
  const broken = state.oaths.filter((o) => o.status === 'broken');
  if (active.length === 0 && broken.length === 0) return '';

  const lines = ['[Active Oaths, Deals & Binding Promises]'];
  if (active.length > 0) {
    lines.push('【当前生效中的约定与契约 — 角色必须牢记并受其约束】');
    for (const o of active.slice(0, 8)) {
      const meta = OATH_KIND_META[o.kind] || OATH_KIND_META.promise;
      lines.push(`- ${meta.emoji}[${meta.label} · ${o.parties}] ${o.terms}${o.penalty ? `（违约后果：${o.penalty}）` : ''}`);
    }
  }
  if (broken.length > 0) {
    lines.push('【已被打破的旧誓 — 留有信任裂痕或追责余波】');
    for (const b of broken.slice(0, 4)) {
      lines.push(`- 💔[${b.parties}] 违背了「${b.terms}」`);
    }
  }
  return lines.join('\n');
};

type ContractsStorageMap = Record<string, TavernContractsLedgerState>;

const readAllContracts = (): ContractsStorageMap => {
  try {
    const raw = localStorage.getItem(TAVERN_CONTRACTS_LEDGER_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

export const loadTavernContractsLedger = (cardId: string): TavernContractsLedgerState => {
  const all = readAllContracts();
  const saved = all[cardId];
  if (!saved || typeof saved !== 'object') return createDefaultContractsLedgerState();
  return {
    ...createDefaultContractsLedgerState(),
    ...saved,
    oaths: Array.isArray(saved.oaths) ? saved.oaths : [],
  };
};

export const saveTavernContractsLedger = (cardId: string, state: TavernContractsLedgerState): TavernContractsLedgerState => {
  const next: TavernContractsLedgerState = { ...state, updatedAt: Date.now() };
  try {
    const all = readAllContracts();
    all[cardId] = next;
    localStorage.setItem(TAVERN_CONTRACTS_LEDGER_STORAGE_KEY, JSON.stringify(all));
  } catch {
    // ignore
  }
  return next;
};
