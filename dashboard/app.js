// Token Launch Radar's dashboard. It reads window.RADAR (written beside dashboard/ by main.ts) and
// renders the ranked board with filters and sorting, a per-protocol detail drawer with the model's
// own arithmetic and the protocol's farm plan, the peer anchors the values hang on, and the live
// tokens those anchors come from. No network: every byte it shows is in data.js.
// Views can be deep-linked: ?cat=Dexs, ?wl=1, ?q=morpho, ?view=detail&slug=<slug>.
(function () {
  'use strict';

  var DATA = window.RADAR;
  var app = document.getElementById('board');
  var statsEl = document.getElementById('stats');
  if (!DATA || !app) return;

  var params = new URLSearchParams(location.search);
  var state = {
    q: params.get('q') || '',
    category: params.get('cat') || 'all',
    chain: params.get('chain') || 'all',
    wl: params.get('wl') === '1',
    sort: 'implied_value_usd',
    dir: -1,
    selected: null,
  };

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days < 30) return days + 'd';
    if (days < 365) return Math.round(days / 30.4) + ' mo';
    return (days / 365).toFixed(1) + ' yr';
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function confPill(c) {
    if (c === 'high') return '<span class="pill hi">confidence high</span>';
    if (c === 'medium') return '<span class="pill md">confidence med</span>';
    return '<span class="pill lo">confidence low</span>';
  }

  // Header stats.
  var totalImplied = DATA.rows.reduce(function (a, r) { return a + r.implied_value_usd; }, 0);
  statsEl.innerHTML = [
    [DATA.board_size, 'protocols ranked'],
    [DATA.watchlist_size + ' / ' + DATA.watchlist_size, 'watchlist covered'],
    [fmtUsd(totalImplied), 'combined implied value'],
    [DATA.global_median_multiple.toFixed(3) + 'x', 'global median mcap/TVL'],
    [DATA.as_of, 'snapshot date'],
  ].map(function (s) { return '<div class="stat"><b>' + esc(s[0]) + '</b><span>' + esc(s[1]) + '</span></div>'; }).join('');

  var categories = [];
  var chains = [];
  DATA.rows.forEach(function (r) {
    var c = r.category || 'Uncategorised';
    if (categories.indexOf(c) < 0) categories.push(c);
    r.chains.forEach(function (ch) { if (chains.indexOf(ch) < 0) chains.push(ch); });
  });
  categories.sort();
  chains.sort();

  app.innerHTML =
    '<div class="method"><h2>How a value is made — model ' + esc(DATA.model_version) + '</h2>' +
    '<p>Implied value = <code>TVL x peer multiple x growth x maturity</code>. The peer multiple is the ' +
    '<b>median market-cap / TVL of the live tokens in the same category</b> in this snapshot (every category is ' +
    'shrunk toward the global median ' + DATA.global_median_multiple.toFixed(3) + 'x with a prior strength of 8 ' +
    'pseudo-peers, so a one-peer category cannot print a fantasy value, and every multiple is clamped to ' +
    '0.02x–1.50x), growth adjusts for the 7-day TVL change, and maturity for how long the protocol has run with no ' +
    'token. Wrapped, staked, bridged and exchange products of tokens that already trade are excluded: every row ' +
    'records no token and is a genuine launch candidate. Click any row for its arithmetic and farm plan.</p></div>' +
    '<div class="controls">' +
    '<input type="search" id="q" placeholder="Search name or slug" value="' + esc(state.q) + '">' +
    '<select id="cat"><option value="all">All categories</option>' +
    categories.map(function (c) { return '<option' + (c === state.category ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select>' +
    '<select id="chain"><option value="all">All chains</option>' +
    chains.map(function (c) { return '<option' + (c === state.chain ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select>' +
    '<label class="chk"><input type="checkbox" id="wl"' + (state.wl ? ' checked' : '') + '> Watchlist only (TVL &ge; $50M)</label>' +
    '<span class="count" id="count"></span></div>' +
    '<div class="wrap"><table><thead><tr id="head"></tr></thead><tbody id="body"></tbody></table></div>' +
    '<div id="drawer"></div>' +
    '<section class="block"><h2>Peer anchors</h2><p class="note">The realised multiples the board hangs on: for each ' +
    'category, the median market cap per dollar of TVL among the live tokens in this same snapshot, and the ' +
    'multiple the model actually used after shrinkage and clamping. A category with few peers leans on the ' +
    'global median instead of its own thin sample.</p>' +
    '<div class="wrap"><table class="small"><thead><tr><th>Category</th><th class="num">Live peers</th>' +
    '<th class="num">Median mcap / TVL</th><th class="num">Multiple used</th></tr></thead><tbody>' +
    DATA.anchors.map(function (a) {
      return '<tr><td>' + esc(a.category) + '</td><td class="num mono">' + a.peers + '</td><td class="num mono">' +
        a.median_multiple.toFixed(3) + 'x</td><td class="num mono">' + a.used_multiple.toFixed(3) + 'x</td></tr>';
    }).join('') + '</tbody></table></div></section>' +
    '<section class="block"><h2>Live comparables</h2><p class="note">The largest tokens that already trade, set ' +
    'aside from the board: their market values are the market\'s own, and their ratios are what the peer ' +
    'anchors above are made of.</p>' +
    '<div class="wrap"><table class="small"><thead><tr><th>Protocol</th><th>Category</th><th class="num">TVL</th>' +
    '<th class="num">Market cap</th><th class="num">mcap / TVL</th><th class="num">7d TVL</th></tr></thead><tbody>' +
    DATA.live.map(function (r) {
      return '<tr><td><span class="name">' + esc(r.name) + '</span></td><td>' + esc(r.category || '—') +
        '</td><td class="num mono">' + fmtUsd(r.tvl_usd) + '</td><td class="num mono">' + fmtUsd(r.mcap_usd) +
        '</td><td class="num mono">' + (r.multiple === null ? 'n/a' : r.multiple.toFixed(3) + 'x') +
        '</td><td class="num mono ' + (r.change_7d > 0 ? 'pos' : r.change_7d < 0 ? 'neg' : '') + '">' + fmtPct(r.change_7d) + '</td></tr>';
    }).join('') + '</tbody></table></div></section>' +
    '<p class="foot">Source: ' + esc(DATA.source) + '. Implied values are this radar\'s own model output, ' +
    'not a prediction that a token will be issued. Farm plans are participation guides, not financial advice.</p>';

  var COLS = [
    ['rank', '#', 'num'],
    ['name', 'Protocol', ''],
    ['category', 'Category', ''],
    ['tvl_usd', 'TVL', 'num'],
    ['change_7d', '7d TVL', 'num'],
    ['peer_multiple', 'Peer x', 'num'],
    ['implied_value_usd', 'Implied value', 'num'],
    ['age_days', 'Age', 'num'],
  ];
  var head = document.getElementById('head');
  head.innerHTML = COLS.map(function (c) {
    return '<th class="' + c[2] + '" data-k="' + c[0] + '">' + c[1] + (state.sort === c[0] ? (state.dir < 0 ? ' ↓' : ' ↑') : '') + '</th>';
  }).join('') + '<th>Signal</th>';
  head.addEventListener('click', function (e) {
    var k = e.target.getAttribute('data-k');
    if (!k) return;
    if (state.sort === k) state.dir = -state.dir;
    else { state.sort = k; state.dir = k === 'name' || k === 'category' ? 1 : -1; }
    render();
  });

  function filtered() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.wl && !r.watchlist) return false;
      if (state.category !== 'all' && (r.category || 'Uncategorised') !== state.category) return false;
      if (state.chain !== 'all' && r.chains.indexOf(state.chain) < 0) return false;
      if (q && r.name.toLowerCase().indexOf(q) < 0 && r.slug.toLowerCase().indexOf(q) < 0) return false;
      return true;
    }).sort(function (a, b) {
      var x = a[state.sort], y = b[state.sort];
      if (x === null || x === undefined) x = state.dir < 0 ? -Infinity : Infinity;
      if (y === null || y === undefined) y = state.dir < 0 ? -Infinity : Infinity;
      if (typeof x === 'string') return state.dir * x.localeCompare(y);
      return state.dir * (x - y);
    });
  }

  function render() {
    var rows = filtered();
    document.getElementById('count').textContent = rows.length + ' of ' + DATA.board_size + ' shown';
    document.getElementById('body').innerHTML = rows.map(function (r) {
      return '<tr data-slug="' + esc(r.slug) + '"' + (state.selected === r.slug ? ' class="sel"' : '') + '>' +
        '<td class="num mono">' + r.rank + '</td>' +
        '<td><span class="name">' + esc(r.name) + '</span><br><span class="slug">' + esc(r.slug) + '</span></td>' +
        '<td>' + esc(r.category || 'Uncategorised') + '<br><span class="chains">' + esc(r.chains.slice(0, 3).join(', ')) + '</span></td>' +
        '<td class="num mono">' + fmtUsd(r.tvl_usd) + '</td>' +
        '<td class="num mono ' + (r.change_7d > 0 ? 'pos' : r.change_7d < 0 ? 'neg' : '') + '">' + fmtPct(r.change_7d) + '</td>' +
        '<td class="num mono">' + r.peer_multiple.toFixed(2) + 'x<span class="slug"> / ' + r.peer_count + ' peers</span></td>' +
        '<td class="num mono"><b>' + fmtUsd(r.implied_value_usd) + '</b></td>' +
        '<td class="num mono">' + fmtAge(r.age_days) + '</td>' +
        '<td>' + (r.watchlist ? '<span class="pill wl">watchlist</span> ' : '') + confPill(r.confidence) + '</td></tr>';
    }).join('');
    head.innerHTML = COLS.map(function (c) {
      return '<th class="' + c[2] + '" data-k="' + c[0] + '">' + c[1] + (state.sort === c[0] ? (state.dir < 0 ? ' ↓' : ' ↑') : '') + '</th>';
    }).join('') + '<th>Signal</th>';
  }

  function openDetail(slug) {
    var r = null;
    DATA.rows.forEach(function (x) { if (x.slug === slug) r = x; });
    if (!r) return;
    state.selected = slug;
    render();
    var growthMult = 1 + (Math.min(100, Math.max(-50, r.change_7d || 0)) / 100) * DATA.model.growth_weight;
    var maturity = r.age_days === null ? DATA.model.unknown_maturity
      : DATA.model.maturity_floor + (Math.min(r.age_days, DATA.model.maturity_days) / DATA.model.maturity_days) * DATA.model.maturity_range;
    document.getElementById('drawer').innerHTML =
      '<aside class="drawer"><button class="x" id="dx" aria-label="Close">x</button>' +
      '<h2>' + esc(r.name) + '</h2><span class="slug">' + esc(r.slug) + '</span> ' +
      (r.watchlist ? '<span class="pill wl">watchlist</span> ' : '<span class="pill">early radar</span> ') + confPill(r.confidence) +
      '<div class="kv">' +
      '<div><span>Board rank</span><b>#' + r.rank + ' of ' + DATA.board_size + '</b></div>' +
      '<div><span>Implied value</span><b>' + fmtUsd(r.implied_value_usd) + '</b></div>' +
      '<div><span>TVL</span><b>' + fmtUsd(r.tvl_usd) + '</b></div>' +
      '<div><span>7d TVL change</span><b>' + fmtPct(r.change_7d) + '</b></div>' +
      '<div><span>Category</span><b>' + esc(r.category || 'Uncategorised') + '</b></div>' +
      '<div><span>Chains</span><b>' + esc(r.chains.join(', ') || 'n/a') + '</b></div>' +
      '<div><span>Tracked since</span><b>' + esc(r.listed_at || 'unknown') + '</b></div>' +
      '<div><span>Age with no token</span><b>' + fmtAge(r.age_days) + '</b></div></div>' +
      '<h3>How this value is made</h3><div class="formula">' +
      'TVL <b>' + fmtUsd(r.tvl_usd) + '</b><br>x peer multiple <b>' + r.peer_multiple.toFixed(3) + 'x</b> (' +
      esc(r.category || 'Uncategorised') + ', ' + r.peer_count + ' live peers)<br>x growth <b>' + growthMult.toFixed(3) +
      '</b> (7d ' + fmtPct(r.change_7d) + ')<br>x maturity <b>' + maturity.toFixed(3) + '</b><br>= <b>' + fmtUsd(r.implied_value_usd) + '</b></div>' +
      '<h3>Farm plan</h3><ol class="steps">' +
      r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol></aside>';
    document.getElementById('dx').addEventListener('click', function () {
      state.selected = null;
      document.getElementById('drawer').innerHTML = '';
      render();
    });
  }

  document.getElementById('body').addEventListener('click', function (e) {
    var tr = e.target.closest('tr');
    if (tr) openDetail(tr.getAttribute('data-slug'));
  });
  document.getElementById('q').addEventListener('input', function (e) { state.q = e.target.value; render(); });
  document.getElementById('cat').addEventListener('change', function (e) { state.category = e.target.value; render(); });
  document.getElementById('chain').addEventListener('change', function (e) { state.chain = e.target.value; render(); });
  document.getElementById('wl').addEventListener('change', function (e) { state.wl = e.target.checked; render(); });

  render();
  app.setAttribute('aria-busy', 'false');
  if (params.get('view') === 'detail' && params.get('slug')) openDetail(params.get('slug'));
})();
