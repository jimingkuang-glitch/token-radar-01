// Token Launch Radar, model v2 ("peer-anchored"): one sealed snapshot in, one ranked board out.
//
// What the board ranks: protocols that record no token in the snapshot and are not a wrapped,
// staked, bridged or exchange product of something that already trades (the same derivative-product
// exclusions the snapshot's watchlist uses), so every row is a genuine launch candidate. The
// snapshot's watchlist (40 protocols at or above the $50M floor) is always covered; the board then
// adds every other launch candidate down to the snapshot's $5M edge, because finding the early
// ones below the floor is the radar's job.
//
// Implied value, from the snapshot's own figures only:
//
//   peers      = live-token protocols in the same DefiLlama category (mcap_usd and tvl_usd known)
//   multiple   = median(mcap / TVL) of those peers, shrunk toward the global median (all 144 live
//                protocols: 0.169) with a prior strength of 8 pseudo-peers, (n x med + 8 x global) /
//                (n + 8), and clamped to [0.02, 1.50]: one miscategorised or one 400x peer (both
//                exist in this snapshot) must not be allowed to print fantasy values on its own
//   growthMult = 1 + clamp(change_7d, -50, +100) / 100 x 0.6     (a missing change counts as 0)
//   maturity   = 0.70 + 0.30 x min(age_days, 1095) / 1095        (unknown listing date: 0.85 flat)
//   implied    = round(tvl_usd x multiple x growthMult x maturity), at least $1
//
// Why peers: a lending market and a DEX do not trade at the same share of their TVL, and the
// snapshot itself says by how much (Lending's live median is 0.13 of TVL, Dexs' is 0.34). Anchoring
// each candidate to the realised multiples of its own category is the defensible way to turn TVL
// into a launch value; the growth and maturity factors then adjust for the two other figures the
// snapshot carries. No protocol name is ever special-cased: one function scores every row, and
// every row carries its multiple, its peer count and a confidence grade so a reader can discount
// the thin categories.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, stated in the dashboard so a reader can re-run the numbers. */
export interface ModelConstants {
  multiple_floor: number;
  multiple_cap: number;
  shrink_peers: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_maturity: number;
}

export const MODEL: ModelConstants = {
  multiple_floor: 0.02,
  multiple_cap: 1.5,
  shrink_peers: 8,
  growth_weight: 0.6,
  growth_floor: -50,
  growth_cap: 100,
  maturity_floor: 0.7,
  maturity_range: 0.3,
  maturity_days: 1095,
  unknown_maturity: 0.85,
};

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-2 (peer-anchored)';

/** How many live-token protocols the dashboard's comparables view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  model: {
    peer_category: string;
    peer_count: number;
    peer_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    confidence: 'high' | 'medium' | 'low';
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  watchlist: boolean;
  implied_value_usd: number;
  peer_multiple: number;
  peer_count: number;
  confidence: 'high' | 'medium' | 'low';
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  multiple: number | null;
}

/** One category's peer anchor: the median realised multiple and how many peers back it. */
export interface PeerAnchor {
  category: string;
  peers: number;
  median_multiple: number;
  used_multiple: number;
}

/** Everything the dashboard needs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  global_median_multiple: number;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  anchors: PeerAnchor[];
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
const bySlugOrder = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Categories that are a product of a token that already trades, per the watchlist's own rule. */
const DERIVATIVE_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

/** Names that begin with an exchange's name are that exchange's own product. */
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;

/** A whole word wrapped, staked or staking in the name marks a derivative product. */
const DERIVATIVE_WORD = /\b(wrapped|staked|staking)\b/i;

/**
 * Whether a protocol is a genuine launch candidate for the board: it records no token, and it is
 * not a wrapped, staked, bridged or exchange product of one that trades.
 */
export function isLaunchCandidate(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && DERIVATIVE_CATEGORIES.has(p.category)) return false;
  if (VERSIONED.test(p.name)) return false;
  if (DERIVATIVE_WORD.test(p.name)) return false;
  if (EXCHANGE_PREFIX.test(p.name)) return false;
  return true;
}

/** The median of a non-empty list of numbers. */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** The peer anchors: one realised multiple per category, shrunk toward the global median when thin. */
export function peerAnchors(snapshot: Snapshot, model: ModelConstants = MODEL): { anchors: Map<string, PeerAnchor>; globalMedian: number } {
  const live = snapshot.protocols.filter((p) => p.mcap_usd !== null && p.tvl_usd > 0);
  const globalMedian = median(live.map((p) => p.mcap_usd! / p.tvl_usd));
  const byCategory = new Map<string, number[]>();
  for (const p of live) {
    const key = p.category ?? 'Uncategorised';
    const list = byCategory.get(key) ?? [];
    list.push(p.mcap_usd! / p.tvl_usd);
    byCategory.set(key, list);
  }
  const anchors = new Map<string, PeerAnchor>();
  for (const [category, ratios] of byCategory) {
    const med = median(ratios);
    const n = ratios.length;
    // Empirical-Bayes shrinkage: the category median counts for n observations, the global median
    // for shrink_peers pseudo-observations, so a one-peer category lands near the global figure.
    const shrunk = (n * med + model.shrink_peers * globalMedian) / (n + model.shrink_peers);
    const used = Math.min(model.multiple_cap, Math.max(model.multiple_floor, shrunk));
    anchors.set(category, { category, peers: n, median_multiple: round4(med), used_multiple: round4(used) });
  }
  return { anchors, globalMedian };
}

/** The multiple one protocol is scored with: its category's anchor, or the global median. */
function multipleFor(p: SnapshotProtocol, anchors: Map<string, PeerAnchor>, globalMedian: number, model: ModelConstants): { multiple: number; peers: number; category: string } {
  const key = p.category ?? 'Uncategorised';
  const anchor = anchors.get(key);
  if (anchor !== undefined) return { multiple: anchor.used_multiple, peers: anchor.peers, category: key };
  return { multiple: Math.min(model.multiple_cap, Math.max(model.multiple_floor, globalMedian)), peers: 0, category: key };
}

/** The full scoring of one protocol: implied value, every factor, and a confidence grade. */
export function impliedValue(
  p: SnapshotProtocol,
  asOf: string,
  anchors: Map<string, PeerAnchor>,
  globalMedian: number,
  model: ModelConstants = MODEL,
): { implied: number; multiple: number; peers: number; peerCategory: string; growthPct: number; growthMult: number; maturityMult: number; age: number | null; confidence: 'high' | 'medium' | 'low' } {
  const age = ageDays(asOf, p.listed_at);
  const { multiple, peers, category } = multipleFor(p, anchors, globalMedian, model);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, finite(p.change_7d, 0)));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const maturityMult = age === null
    ? model.unknown_maturity
    : model.maturity_floor + (Math.min(Math.max(age, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const implied = Math.max(1, Math.round(p.tvl_usd * multiple * growthMult * maturityMult));
  const confidence: 'high' | 'medium' | 'low' =
    peers >= 8 && p.change_7d !== null && age !== null ? 'high' : peers >= 4 ? 'medium' : 'low';
  return { implied, multiple, peers, peerCategory: category, growthPct, growthMult, maturityMult, age, confidence };
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const { anchors, globalMedian } = peerAnchors(snapshot, model);
  const watch = new Set(snapshot.watchlist);
  const chosen = snapshot.protocols.filter((p) => watch.has(p.slug) || isLaunchCandidate(p));
  const scored = chosen.map((p) => ({ p, v: impliedValue(p, snapshot.as_of, anchors, globalMedian, model) }));
  scored.sort((a, b) => b.v.implied - a.v.implied || bySlugOrder(a.p.slug, b.p.slug));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token' as const,
    watchlist: watch.has(s.p.slug),
    age_days: s.v.age,
    implied_value_usd: s.v.implied,
    model: {
      peer_category: s.v.peerCategory,
      peer_count: s.v.peers,
      peer_multiple: round4(s.v.multiple),
      growth_pct: s.v.growthPct,
      growth_multiplier: round4(s.v.growthMult),
      maturity_multiplier: round4(s.v.maturityMult),
      confidence: s.v.confidence,
    },
    farm_steps: farmSteps(s.p, s.v.age).map(stepText),
  }));
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The category's core deposit action, in words a farmer can follow. */
function coreAction(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const n = p.name;
  if (c.includes('risk curator')) return `Deposit $${capital} of USDC into the largest ${n} curated vault on ${chain}; read the curator's mandate and the vault's asset list before you confirm, and keep the vault shares in the wallet.`;
  if (c.includes('capital allocator')) return `Deposit $${capital} of USDC into ${n}'s flagship vault on ${chain} and keep the shares; allocator vaults route the funds onward, so note which strategy the vault page names.`;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${n} on ${chain}; if you borrow, borrow at most 30% against it and keep the health factor above 1.6 so a normal week cannot liquidate you.`;
  if (c.includes('dex')) return `Provide $${capital} split evenly between USDC and ETH to ${n}'s highest-TVL pool on ${chain}; if the pool is concentrated, set a range about 10% either side of the price and note it in your log.`;
  if (c.includes('deriv') || c.includes('perpetual')) return `Deposit $${capital} of USDC as margin on ${n} and open one small position (at most 2x, about a fifth of the margin) so the account records real trading volume.`;
  if (c.includes('basis')) return `Deposit $${capital} of USDC into ${n}'s basis vault on ${chain} and keep the shares; the vault runs the hedge, so your job is the deposit and the hold.`;
  if (c.includes('rwa')) return `Complete ${n}'s onboarding or KYC if it asks, then mint $${capital} of its yield asset on ${chain} and hold it; keep the onboarding confirmation with your farm log.`;
  if (c.includes('yield aggregator')) return `Deposit $${capital} of USDC into ${n}'s auto-compounding vault on ${chain} and keep the vault shares; compounding vaults count the shares, not the clicks.`;
  if (c.includes('yield')) return `Deposit $${capital} of USDC into ${n}'s main vault on ${chain} and stake the receipt token in the same app if it offers staking, so both balances sit in your wallet.`;
  if (c.includes('liquidity manager')) return `Deposit $${capital} of USDC into a ${n} managed vault on ${chain}; the manager rebalances the range, so check the vault's fee and rebalance history once before you deposit.`;
  if (c.includes('leveraged')) return `Deposit $${capital} of USDC into ${n} on ${chain} with leverage capped at 2x; set a calendar reminder to check the position weekly, because leveraged farms decay quietly.`;
  if (c.includes('farm')) return `Deposit $${capital} of USDC into ${n}'s main farm on ${chain} and stake the LP or deposit receipt in the farm contract it names.`;
  if (c.includes('chain')) return `Bridge $${capital} of USDC to ${chain} and make ${n}'s own apps your weekly route: one swap and one deposit a week from the same wallet builds the on-chain history.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${n} on ${chain} for the longest term it offers and keep the policy NFT or receipt in the wallet.`;
  if (c.includes('prediction')) return `Fund $${capital} and take one position in ${n}'s most liquid market; a settled position in the history counts for more than an open bet.`;
  if (c.includes('staking')) return `Stake $${capital} of the chain's staking asset through ${n} and keep the liquid receipt token in the same wallet.`;
  return `Deposit $${capital} of USDC into ${n} on ${chain} through its own app and keep the position open; if it offers a points or rewards page, enrol the same wallet there first.`;
}

/** The category's weekly qualifying action. */
function weeklyAction(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  const n = p.name;
  if (c.includes('lend') || c.includes('cdp')) return `Repeat one small action on ${n} each week: supply or repay about $10, or adjust the borrow once, so every weekly snapshot shows a live position and a fresh transaction.`;
  if (c.includes('dex')) return `Swap about $20 through ${n} once a week, alternating direction, so the wallet shows regular volume rather than one deposit and silence.`;
  if (c.includes('deriv') || c.includes('perpetual')) return `Trade one small position on ${n} each week (about $50 of notional, closed the same day) so the account builds a weekly volume record.`;
  if (c.includes('chain')) return `Make two native transactions on the chain each week (a swap and a transfer between your own wallets count) so the wallet reads as a resident, not a visitor.`;
  return `Make one qualifying action on ${n} each week: a small deposit, a claim of accrued rewards, or a governance vote if one is open, so the wallet never sits idle between snapshots.`;
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time, derived from the
 * protocol's own record (category, chains, TVL, age) rather than a hand-written list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  return [
    {
      text: `Set up a fresh wallet for ${p.name} that holds only the funds you plan to farm, and keep its seed phrase offline on paper.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: coreAction(p, capital, chain),
      cost: `$${capital} of capital and about $${capital >= 150 ? 8 : 4} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: weeklyAction(p),
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot, and do not split it across wallets: one wallet with a continuous record is what a distribution can measure.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Once a week open ${p.name}'s own points or rewards page from the link its app publishes, check the wallet's standing, and never pay a third party to claim or boost it.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes a week',
    },
    {
      text: `Keep a farm log with the wallet, the dates and every transaction hash, and set an exit rule now: withdraw if ${p.name}'s TVL falls more than 40% in a week or the team confirms a token with no community allocation.`,
      cost: 'nothing but the log',
      time: '5 minutes to set up, 2 minutes a week',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's comparables view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
      multiple: p.mcap_usd !== null && p.tvl_usd > 0 ? round4(p.mcap_usd / p.tvl_usd) : null,
    }));
}

/** A board row's compact form for data.js. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    listed_at: row.listed_at,
    age_days: row.age_days,
    watchlist: row.watchlist,
    implied_value_usd: row.implied_value_usd,
    peer_multiple: row.model.peer_multiple,
    peer_count: row.model.peer_count,
    confidence: row.model.confidence,
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const { anchors, globalMedian } = peerAnchors(snapshot, model);
  const early = board.filter((r) => !r.watchlist).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    global_median_multiple: round4(globalMedian),
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    anchors: [...anchors.values()].sort((a, b) => b.peers - a.peers || bySlugOrder(a.category, b.category)),
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slugs: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value: a board that ranks nothing by value is not a ranking`;
  }
  if (board.length < 100 || board.length > 4000) return `the board holds ${board.length} rows, outside 100..4000`;
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) {
      const t = s.trim();
      if (t.length < 20 || t.length > 600) return `${r.slug} has a farm step of ${t.length} characters`;
    }
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
