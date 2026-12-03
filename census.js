/* HappyHearts Census pages (Entry, Records, Census, Price list) for the attendance app.
   Talks to the Apps Script through window.HHC (set up in index.html) → census(pin, action, args) in Census.gs. */
(function () {
  'use strict';
  var B = null, E = null, REC = null, REP = null, PL = { q: '' };
  var TL = { Lab: 'Laboratory', Procedure: 'Procedure', Histopath: 'Histopath', Consult: 'Consultation', Other: 'Other' };
  var DL = { Regular: 'Regular', Senior: 'Senior', PWD: 'PWD', Complimentary: 'Free / c/o', Other: 'Custom', Markup: '▲ Inpatient (+%)', PctOff: '▼ Discount (−%)' };
  var MARKUPS = [5, 10, 15, 20, 25];

  /* ---------- small helpers ---------- */
  function $(s, el) { return (el || document).querySelector(s); }
  function $$(s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(v) { var n = parseFloat(v); return isFinite(n) ? n : 0; }
  function r2(n) { return Math.round(n * 100) / 100; }
  function peso(n) { n = Number(n) || 0; return (n < 0 ? '−₱' : '₱') + Math.abs(n).toLocaleString('en-PH', { maximumFractionDigits: 2 }); }
  /* All dates show as month/day/year, e.g. 12/02/2026 */
  function nd(s) { if (!s) return ''; var p = String(s).slice(0, 10).split('-'); return p.length === 3 ? p[1] + '/' + p[2] + '/' + p[0] : s; }
  function sd(s) { return nd(s); }
  function lastDay(ym) { var p = ym.split('-'); return ym + '-' + new Date(Date.UTC(+p[0], +p[1], 0)).getUTCDate(); }
  function range(a, b) { return a === b ? nd(a) : nd(a) + ' – ' + nd(b); }
  function short(n) { return String(n).replace(/\s*\(.*\)\s*$/, '').replace(' with Platelet', ''); }
  function call(action, args) { return window.HHC.run('census', window.HHC.pin(), action, args || {}); }
  function toast(msg, err) {
    var t = document.createElement('div'); t.className = 'cz-toast' + (err ? ' err' : ''); t.textContent = msg;
    document.body.appendChild(t); setTimeout(function () { t.remove(); }, err ? 5000 : 2600);
  }
  function fail(e) { toast((e && e.message || String(e)).replace(/^Exception:\s*/, ''), true); }
  function modal(html) {
    var m = document.createElement('div'); m.className = 'cz-modal';
    m.innerHTML = '<div class="cz-sheet">' + html + '</div>';
    m.addEventListener('click', function (e) { if (e.target === m) m.remove(); });
    document.body.appendChild(m); return m;
  }
  /* Ask for the user's own login PIN (and a reason if needed) before changing or removing saved data. */
  function askPin(title, note, withReason) {
    return new Promise(function (resolve) {
      var d = modal('<h2>' + esc(title) + '</h2>' + (note ? '<p class="hint">' + note + '</p>' : '') +
        (withReason ? '<label>Reason</label><input id="apR" placeholder="e.g. wrong entry, duplicate">' : '') +
        '<label>Your login PIN</label><input id="apP" type="password" inputmode="numeric" autocomplete="off" maxlength="8">' +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:16px"><button class="btn ghost" id="apX">Cancel</button><button class="btn" id="apOk">Continue</button></div>');
      var ok = function () {
        var pin = $('#apP', d).value.trim(), why = withReason ? $('#apR', d).value.trim() : '';
        if (withReason && !why) return toast('Type the reason', true);
        if (!/^\d{4,8}$/.test(pin)) return toast('Type your 4–8 digit PIN', true);
        d.remove(); resolve({ pin: pin, reason: why });
      };
      $('#apX', d).onclick = function () { d.remove(); resolve(null); };
      $('#apOk', d).onclick = ok;
      $('#apP', d).addEventListener('keydown', function (e) { if (e.key === 'Enter') ok(); });
      setTimeout(function () { var f = $(withReason ? '#apR' : '#apP', d); if (f) f.focus(); }, 50);
    });
  }
  function spin(el) { el.innerHTML = '<div class="cz-spin"></div>'; }
  function row(a, b, cls) { return '<div class="cz-r' + (cls ? ' ' + cls : '') + '"><span>' + a + '</span><b>' + b + '</b></div>'; }
  function stat(v, l) { return '<div class="stat"><b>' + esc(v) + '</b><span>' + esc(l) + '</span></div>'; }
  function boot() { return B ? Promise.resolve(B) : call('bootstrap').then(function (b) { B = b; return b; }); }

  /* ---------- styles (scoped to .cz) ---------- */
  var css = document.createElement('style');
  css.textContent = [
    'nav{overflow-x:auto;scrollbar-width:none}nav::-webkit-scrollbar{display:none}',
    '.cz h2{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}',
    '.cz .grid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}',
    '.cz .grid3{display:grid;grid-template-columns:1.3fr .8fr .8fr;gap:10px}',
    '@media(max-width:520px){.cz .grid3{grid-template-columns:1fr 1fr}.cz .grid3>div:first-child{grid-column:1/-1}}',
    '.cz .stats5{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-bottom:18px}',
    '@media(min-width:720px){.cz .stats5{grid-template-columns:repeat(5,minmax(0,1fr))}.cz .cols2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}.cz .cols2>.card{margin-bottom:0}.cz .cols2{margin-bottom:18px}}',
    '@media(min-width:980px){.cz-entry{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.05fr);gap:18px;align-items:start}.cz-entry>div>.card:last-child{margin-bottom:0}.cz-right{position:sticky;top:12px}}',
    '.cz label{display:block;font-size:13px;color:var(--mute);margin:10px 0 4px}',
    '.cz textarea{font:inherit;font-size:16px;padding:12px;border:1px solid var(--line);border-radius:10px;background:var(--bg);width:100%}',
    '.cz .chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}',
    '.cz .chips.cols{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr))}.cz .chips.cols .chip{text-align:left;border-radius:10px}',
    '.cz .res.cols{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));max-height:420px}',
    '.cz .res.cols .ri{border-top:0;border-bottom:1px solid var(--line);border-right:1px solid var(--line)}',
    '.cz .labno{display:flex;gap:6px}.cz .labno input[readonly]{background:#f6f8fb;color:var(--mute)}.cz .labno .btn{min-height:44px;padding:6px 12px;flex:none}',
    '.cz .tot2{background:var(--soft);border:1px solid var(--line)}.cz .tot2 .big{font-size:26px;font-weight:700;color:var(--pri);font-variant-numeric:tabular-nums;margin:2px 0 8px}',
    '.cz .pl input{min-height:36px;padding:6px 6px;font-size:14px;width:70px;text-align:right;background:#fff}',
    '.cz .pl td{padding:6px 4px;vertical-align:middle}.cz .pl td.nm{min-width:170px}.cz .pl .saved{color:var(--ok);font-size:12px}',
    '.cz .pl th{font-size:12px;white-space:normal;vertical-align:bottom}',
    '.cz .chip{border:1px solid var(--line);background:#fff;border-radius:99px;padding:7px 13px;font:inherit;font-size:14px;cursor:pointer;min-height:38px}',
    '.cz .chip:hover{border-color:var(--pri);color:var(--pri)}.cz .chip.on{background:var(--pri);border-color:var(--pri);color:#fff}',
    '.cz .chip.mk{border-color:#f4b183;color:#b4530b;background:#fff7ef}.cz .chip.mk.on{background:#c2410c;border-color:#c2410c;color:#fff}',
    '.cz .chip.dc{border-color:#9bd3b4;color:#047857;background:#f0fbf5}.cz .chip.dc.on{background:#047857;border-color:#047857;color:#fff}',
    '.cz .pctbox{margin-top:10px;padding:10px 12px;border-radius:12px;display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:14px}',
    '.cz .pctbox.mk{background:#fff4e8;border:1.5px solid #f4b183;color:#9a3412}.cz .pctbox.dc{background:#ecfdf3;border:1.5px solid #9bd3b4;color:#065f46}',
    '.cz .pctbox input{width:80px;min-height:38px;text-align:right;font-weight:700}',
    '.cz .tg.t-mk{background:#c2410c;color:#fff}.cz .tg.t-dc{background:#047857;color:#fff}',
    '.cz .res{max-height:340px;overflow:auto;border:1px solid var(--line);border-radius:12px;margin-top:10px}',
    '.cz .ri{display:flex;justify-content:space-between;gap:12px;padding:10px 12px;border-top:1px solid var(--line);cursor:pointer}',
    '.cz .ri:first-child{border-top:0}.cz .ri:hover,.cz .ri.hi{background:var(--soft)}.cz .ri small{display:block;color:var(--mute);font-size:12px}',
    '.cz .ri .p{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}',
    '.cz .ln{border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin-top:10px;background:#fbfcfe}',
    '.cz .ln .hd{display:flex;gap:8px;align-items:flex-start}.cz .ln .hd b{flex:1;font-size:15px}',
    '.cz .ln .x{border:0;background:none;color:var(--mute);font-size:22px;line-height:1;cursor:pointer;padding:0 4px}',
    '.cz .ln .f{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 10px}',
    '.cz .ln .f label{margin:6px 0 2px;font-size:12px}.cz .ln input{min-height:40px;padding:8px 10px;font-size:15px}',
    '.cz .ln .net{font-size:13px;color:var(--mute);text-align:right;margin-top:6px}',
    '.cz .tg{display:inline-block;font-size:11px;font-weight:700;padding:2px 8px;border-radius:99px;vertical-align:middle;white-space:nowrap}',
    '.cz .t-Lab{background:#e5eefb;color:#0b57c2}.cz .t-Procedure{background:#fff1dc;color:#a35a00}.cz .t-Histopath{background:#f0e8fd;color:#6b2fc0}',
    '.cz .t-Consult{background:#e3f4ea;color:#17784e}.cz .t-Other{background:#eee;color:#444}.cz .t-no{background:#fde8eb;color:#c8102e}',
    '.cz .sum{background:var(--ink);color:#fff;border-radius:16px;padding:14px 16px;margin-bottom:12px}',
    '.cz .sum .cz-r{border-color:rgba(255,255,255,.15);align-items:center}.cz .sum .cz-r span{white-space:nowrap}.cz .sum .hh b{font-size:22px}',
    '.cz-r{display:flex;justify-content:space-between;gap:12px;padding:7px 0;border-top:1px solid var(--line);font-size:15px}',
    '.cz-r:first-child{border-top:0}.cz-r b{font-variant-numeric:tabular-nums;white-space:nowrap}',
    '.cz-r.tot{border-top:2px solid var(--ink);font-weight:700}',
    '.cz .hero2{background:var(--pri);color:#fff;border:0}.cz .hero2 .big{font-size:clamp(34px,6vw,48px);font-weight:700;line-height:1.1;margin:4px 0 10px;font-variant-numeric:tabular-nums}',
    '.cz .hero2 .cz-r{border-color:rgba(255,255,255,.25)}',
    '.cz .t{width:100%;border-collapse:collapse;font-size:14px}.cz .t th{position:sticky;top:0;background:#fff}',
    '.cz .t td,.cz .t th{padding:8px 6px}.cz .scroll{max-height:460px;overflow:auto}',
    '.cz .vc{border:1px solid var(--line);border-radius:12px;padding:11px 13px;margin-bottom:8px;cursor:pointer;background:#fff}',
    '.cz .vc:hover{border-color:var(--pri)}.cz .vc .top{display:flex;justify-content:space-between;gap:10px}.cz .vc small{color:var(--mute)}',
    '.cz .vc .its{font-size:13px;color:var(--mute);margin-top:3px}.cz .void{opacity:.5;text-decoration:line-through}',
    '.cz table.plist td{padding:8px 8px;vertical-align:top;border-bottom:1px solid var(--line)}.cz table.plist tr.vc{border:0;border-radius:0;margin:0;padding:0}.cz table.plist tr.vc:hover{background:var(--soft)}',
    '.cz .warn{background:#fff4e0;color:#8a4b00;border-radius:8px;padding:6px 10px;font-size:13px;margin-top:6px}',
    '.cz .seg2{display:flex;flex-wrap:wrap;gap:6px}',
    '.cz-toast{position:fixed;left:50%;transform:translateX(-50%);bottom:24px;z-index:99;background:#0d1626;color:#fff;padding:12px 18px;border-radius:12px;font-size:15px;max-width:92vw;box-shadow:0 8px 24px rgba(0,0,0,.2)}',
    '.cz-toast.err{background:#c8102e}',
    '.cz-modal{position:fixed;inset:0;background:rgba(13,22,38,.45);z-index:90;display:flex;align-items:flex-end;justify-content:center}',
    '.cz-sheet{background:#fff;width:100%;max-width:640px;max-height:90vh;overflow:auto;border-radius:18px 18px 0 0;padding:20px}',
    '@media(min-width:720px){.cz-modal{align-items:center}.cz-sheet{border-radius:18px}}',
    '.cz-sheet label{display:block;font-size:13px;color:var(--mute);margin:10px 0 4px}',
    '.cz-spin{width:26px;height:26px;border:3px solid var(--soft);border-top-color:var(--pri);border-radius:50%;animation:czs .8s linear infinite;margin:30px auto}',
    '@keyframes czs{to{transform:rotate(360deg)}}',
    '.cz .sug{position:relative}.cz .sug .res{position:absolute;left:0;right:0;z-index:20;background:#fff;box-shadow:0 10px 24px rgba(0,0,0,.1);margin-top:4px}',
    /* phones */
    '@media(max-width:600px){' +
      '.cz h2{font-size:18px}.cz .card{padding:14px}' +
      '.cz .chip{padding:6px 11px;font-size:14px;min-height:34px}' +
      '.cz .cz-ctl{grid-template-columns:1fr}.cz .cz-ctl>div:last-child .btn{min-height:44px;padding:8px 10px}' +
      '.cz .stats5{gap:8px}.cz .stats5 .stat{padding:10px 12px}.cz .stats5 .stat b{font-size:24px}.cz .stats5 .stat span{font-size:12.5px}' +
      '.cz-r{font-size:14px;padding:6px 0}.cz .tot2 .big{font-size:24px}' +
      '.cz .t{font-size:12.5px}.cz .t td,.cz .t th{padding:6px 5px}.cz .scroll{overflow-x:auto;-webkit-overflow-scrolling:touch}' +
      '.cz .scroll .t{min-width:520px}.cz .plist{min-width:0!important}' +
      '.cz .hero2 .big{font-size:30px}' +
    '}',
    '@media print{header,nav,.noprint{display:none!important}main{padding:0}.cz .scroll{max-height:none;overflow:visible}.cz .hero2{background:#fff;color:#000;border:1px solid #000}.card{break-inside:avoid}}'
  ].join('\n');
  document.head.appendChild(css);

  /* ================================================================ ENTRY */
  function ageAt(bday, onDate) {
    if (!bday || !onDate) return '';
    var b = bday.split('-').map(Number), o = onDate.split('-').map(Number);
    var m = (o[0] - b[0]) * 12 + (o[1] - b[1]) - (o[2] < b[2] ? 1 : 0);
    return m < 0 ? '' : m < 12 ? m + ' mos' : String(Math.floor(m / 12));
  }
  /* Numbers: H = PATIENT No. (one per person, from the Patient Registry once it is on), P = procedure / histopath visit no., C = consult visit no.
     Shown automatically; Edit lets staff type one. Picking a patient from the suggestions brings their Patient No. */
  var NOS = [['labNo', 'Patient No.', 'H'], ['procNo', 'Procedure No.', 'P'], ['consultNo', 'Consult No.', 'C']];
  function blankNos() { return { labNo: { v: '', auto: true }, procNo: { v: '', auto: true }, consultNo: { v: '', auto: true } }; }
  function needed(lines) {
    var t = lines.map(function (l) { return l.type; });
    var lab = t.some(function (x) { return x === 'Lab' || x === 'Other'; }), proc = t.some(function (x) { return x === 'Procedure' || x === 'Histopath'; });
    return { labNo: lab || !!B.registry, procNo: proc, consultNo: t.length > 0 && !lab && !proc };
  }
  function renderNums() {
    var e = E, el = $('#eNums'); if (!el) return;
    /* nothing added yet: follow the tab that is open (Procedure / Histopath → P, Consultation → C, Lab / Other → H) */
    var nd = e.lines.length ? needed(e.lines) : needed([{ type: e.tab }]);
    var show = NOS.filter(function (n) { return nd[n[0]]; });
    el.innerHTML = show.length ? '<div class="grid2">' + show.map(function (n) {
      var o = e.nos[n[0]], val = o.auto ? (o.v || (e.peek && e.peek.date === e.date ? e.peek[n[0]] : '…')) : o.v;
      var reg = n[0] === 'labNo' && B.registry, note = !reg ? (o.auto ? '(auto)' : '') : o.fixed ? '(this patient’s number)' : o.auto ? '(new patient; a returning patient keeps their own)' : '';
      return '<div><label>' + n[1] + (note ? ' <span style="font-weight:400">' + note + '</span>' : '') + '</label><div class="labno"><input data-no="' + n[0] + '" value="' + esc(val) + '"' + (o.auto || o.fixed ? ' readonly' : '') + '>' +
        (o.auto ? '<button type="button" class="btn ghost" data-noedit="' + n[0] + '">Edit</button>' : '') + '</div></div>';
    }).join('') + '</div>' : '<p class="hint" style="margin:10px 0 0">The patient number appears when you add a test or service (H = lab / other, P = procedure / histopath, C = consult only).</p>';
    $$('[data-noedit]', el).forEach(function (b) { b.onclick = function () {
      var k = b.getAttribute('data-noedit'), o = e.nos[k]; o.v = $('input[data-no="' + k + '"]', el).value; o.auto = false; renderNums();
      var i = $('input[data-no="' + k + '"]', el); i.focus(); i.select(); }; });
    $$('input[data-no]', el).forEach(function (i) { i.addEventListener('input', function () { e.nos[i.getAttribute('data-no')].v = i.value; }); });
  }
  function blank() { return { id: null, date: B.today, nos: blankNos(), peek: null, birthday: '', patient: '', age: '', sex: '', discountType: 'Regular', pct: 0, remarks: '', lines: [], tab: B.perms.types[0], q: '', group: '', hi: 0 }; }

  function viewEntry() {
    var el = $('#v-entry');
    if (!E) E = blank();
    var e = E, P = B.perms;
    el.innerHTML = '<div class="cz"><div class="cz-entry">' +
      '<div>' +
        '<div class="card"><h2>' + (e.id ? 'Edit record' : 'New entry') + (e.id ? '<span class="tag warn">Editing</span>' : '') + '</h2>' +
          '<div><div><label>Date of visit <span style="font-weight:400">(change for late entries)</span></label><input type="date" id="eDate" value="' + esc(e.date) + '" max="' + esc(B.today) + '"></div>' +
          '</div><div id="eNums"></div>' +
          (e.date < B.today ? '<p class="warn" style="margin-top:8px">Late entry for ' + esc(nd(e.date)) + '. It will be counted on that date.</p>' : '') +
          '<div class="sug"><label>Patient name (Last, First)</label><input id="ePat" autocomplete="off" value="' + esc(e.patient) + '" placeholder="e.g. Dela Cruz, Juan"><div id="eSug"></div></div>' +
          '<div class="grid3"><div><label>Birthday</label><input type="date" id="eBday" value="' + esc(e.birthday) + '" min="1900-01-01" max="' + esc(B.today) + '"></div>' +
          '<div><label>Age' + (e.birthday ? ' <span style="font-weight:400">(from birthday)</span>' : '') + '</label><input id="eAge" inputmode="numeric" value="' + esc(e.birthday ? ageAt(e.birthday, e.date) : e.age) + '"' +
          (e.birthday ? ' readonly style="background:#f6f8fb"' : ' placeholder="type age"') + '></div>' +
          '<div><label>Sex</label><select id="eSex"><option value=""></option><option' + (e.sex === 'F' ? ' selected' : '') + '>F</option><option' + (e.sex === 'M' ? ' selected' : '') + '>M</option></select></div></div>' +
          '<label>Discount</label><div class="seg2" id="eDisc">' + B.discounts.filter(function (d) { return d !== 'Other' || e.discountType === 'Other'; }).map(function (d) {
            return '<button type="button" class="chip' + (d === 'Markup' ? ' mk' : d === 'PctOff' ? ' dc' : '') + (e.discountType === d ? ' on' : '') + '" data-d="' + d + '">' + (d === 'Other' ? 'Saved prices' : DL[d]) + '</button>'; }).join('') + '</div><div id="ePct"></div>' +
        '</div>' +
        '<div class="card"><h2>Add tests / services</h2>' +
          '<div class="seg2" id="eTabs">' + P.types.map(function (t) { return '<button type="button" class="chip' + (e.tab === t ? ' on' : '') + '" data-t="' + t + '">' + TL[t] + '</button>'; }).join('') + '</div>' +
          '<input id="eQ" style="margin-top:12px" placeholder="Search: cbc, chem 12, ecg, 2d echo, whole abdomen, appendix…  (Enter adds the top one)" value="' + esc(e.q) + '" autocomplete="off">' +
          '<div id="eGroups"></div><div id="eRes"></div>' +
          '<button type="button" class="btn ghost" id="eCustom" style="margin-top:12px;min-height:40px;padding:8px 14px">+ Item not in the list</button>' +
        '</div>' +
      '</div>' +
      '<div class="cz-right">' +
        '<div class="card"><h2>Selected <span class="hint" style="margin:0" id="eCount"></span></h2><div id="eLines"></div>' +
          '<label>Remarks</label><textarea id="eRem" rows="2" placeholder="e.g. c/o Dr. ___, PEME, OR no.">' + esc(e.remarks) + '</textarea></div>' +
        '<div class="sum" id="eSum"></div>' +
        '<div class="grid2 noprint"><button type="button" class="btn ghost" id="eClear">' + (e.id ? 'Cancel edit' : 'Clear') + '</button><button type="button" class="btn" id="eSave">Save entry</button></div>' +
      '</div>' +
    '</div></div>';

    var map = { ePat: 'patient', eAge: 'age', eSex: 'sex', eRem: 'remarks' };
    Object.keys(map).forEach(function (id) { $('#' + id).addEventListener('input', function () { e[map[id]] = this.value; }); });
    /* Birthday: update the age only; redrawing the form while typing kicked the cursor out before the year was finished. */
    var bdSet = function () {
      var x = $('#eBday').value, ok = /^(19|20)\d\d-\d\d-\d\d$/.test(x) && x <= B.today, a = $('#eAge');
      e.birthday = ok ? x : '';
      if (ok) { a.value = ageAt(x, e.date); a.readOnly = true; a.style.background = '#f6f8fb'; }
      else if (a.readOnly) { a.readOnly = false; a.style.background = ''; a.value = e.age || ''; a.placeholder = 'type age'; }
    };
    $('#eBday').addEventListener('input', bdSet); $('#eBday').addEventListener('change', bdSet);
    $('#eDate').addEventListener('change', function () { if (!this.value) return; e.date = this.value; viewEntry(); });
    if (!e.peek || e.peek.date !== e.date) {
      var d = e.date;
      call('peekNos', { date: d }).then(function (p) { if (E === e && e.date === d) { p.date = d; e.peek = p; renderNums(); } }).catch(function () {});
    }
    $('#ePat').addEventListener('input', suggest);
    /* typing a different name after picking a patient: their number no longer applies */
    $('#ePat').addEventListener('input', function () { if (e.nos.labNo.fixed) { e.nos.labNo = { v: '', auto: true }; renderNums(); } });
    $('#ePat').addEventListener('blur', function () { setTimeout(function () { var s = $('#eSug'); if (s) s.innerHTML = ''; }, 200); });
    var applyAll = function () {
      if (e.discountType !== 'Other') e.lines.forEach(function (l) { l.manual = false; l.charged = defCharged(l); applyFees(l); pctPF(l); });
      reprice(); lines();
    };
    /* Inpatient markup (+5 to +25%, orange) or a custom % discount (green) */
    var pctBox = function () {
      var el = $('#ePct'); if (!el) return;
      if (e.discountType === 'Markup') {
        el.innerHTML = '<div class="pctbox mk"><b>Inpatient price — add:</b>' + MARKUPS.map(function (m) { return '<button type="button" class="chip mk' + (e.pct === m ? ' on' : '') + '" data-mk="' + m + '">+' + m + '%</button>'; }).join('') + '<span style="flex-basis:100%;font-size:13px">Prices go UP by this %.</span></div>';
        $$('#ePct [data-mk]').forEach(function (b) { b.onclick = function () { e.pct = +b.getAttribute('data-mk'); pctBox(); applyAll(); }; });
      } else if (e.discountType === 'PctOff') {
        el.innerHTML = '<div class="pctbox dc"><b>Discount:</b><input id="ePctIn" inputmode="decimal" value="' + (e.pct || '') + '" placeholder="e.g. 10"><b>% off</b><span style="flex-basis:100%;font-size:13px">Prices go DOWN by this %.</span></div>';
        $('#ePctIn').addEventListener('input', function () { var x = parseFloat(this.value); e.pct = x > 0 && x < 100 ? x : 0; applyAll(); });
      } else el.innerHTML = '';
    };
    pctBox();
    $$('#eDisc .chip').forEach(function (b) { b.onclick = function () {
      var d = b.getAttribute('data-d');
      if (d !== e.discountType) e.pct = d === 'Markup' ? 5 : 0;
      e.discountType = d; $$('#eDisc .chip').forEach(function (x) { x.classList.toggle('on', x === b); });
      pctBox(); applyAll(); if (d === 'PctOff') $('#ePctIn').focus(); }; });
    $$('#eTabs .chip').forEach(function (b) { b.onclick = function () {
      e.tab = b.getAttribute('data-t'); e.group = ''; e.q = ''; $('#eQ').value = '';
      $$('#eTabs .chip').forEach(function (x) { x.classList.toggle('on', x === b); }); results(); renderNums(); $('#eQ').focus(); }; });
    $('#eQ').addEventListener('input', function () { e.q = this.value; e.hi = 0; results(); });
    $('#eQ').addEventListener('keydown', function (ev) {
      var items = $$('#eRes .ri');
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); if (!items.length) return; e.hi = (e.hi + (ev.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; items.forEach(function (x, i) { x.classList.toggle('hi', i === e.hi); }); items[e.hi].scrollIntoView({ block: 'nearest' }); }
      if (ev.key === 'Enter') { ev.preventDefault(); if (items[e.hi]) { add(items[e.hi].getAttribute('data-id')); this.value = ''; e.q = ''; e.hi = 0; results(); } }
    });
    $('#eCustom').onclick = custom;
    $('#eClear').onclick = function () { E = blank(); viewEntry(); };
    $('#eSave').onclick = save;
    results(); lines();
  }

  var sugT;
  function suggest() {
    var q = this.value; clearTimeout(sugT);
    if (q.trim().length < 2) { $('#eSug').innerHTML = ''; return; }
    sugT = setTimeout(function () {
      call('searchPatients', { q: q }).then(function (list) {
        var s = $('#eSug'); if (!s) return;
        s.innerHTML = list.length ? '<div class="res">' + list.map(function (p, i) {
          return '<div class="ri" data-i="' + i + '"><div>' + (p.no ? '<b>' + esc(p.no) + '</b> · ' : '') + esc(p.name) + '<small>' + esc([p.birthday ? 'born ' + nd(p.birthday) : '', p.age, p.sex].filter(Boolean).join(' / ')) +
            (p.visits ? ' · ' + p.visits + ' visit' + (p.visits > 1 ? 's' : '') + ' · last ' + esc(nd(p.last)) : ' · no Main visit yet') + '</small></div></div>'; }).join('') + '</div>' : '';
        $$('.ri', s).forEach(function (r) { r.onmousedown = function () {
          var p = list[+r.getAttribute('data-i')]; E.patient = p.name; E.age = p.age; E.sex = p.sex; E.birthday = p.birthday || '';
          E.nos.labNo = p.no ? { v: p.no, auto: false, fixed: true } : { v: '', auto: true };
          s.innerHTML = ''; viewEntry(); }; });
      }).catch(function () {});
    }, 250);
  }

  function groupsOf(t) { var seen = {}, o = []; B.prices.forEach(function (p) { if (p.type === t && p.active && p.group && !seen[p.group]) { seen[p.group] = 1; o.push(p.group); } }); return o; }

  function results() {
    var e = E, q = e.q.trim().toLowerCase(), gs = groupsOf(e.tab);
    $('#eGroups').innerHTML = !q && gs.length > 1 ? '<div class="chips cols">' + gs.map(function (g) {
      return '<button type="button" class="chip' + (e.group === g ? ' on' : '') + '" data-g="' + esc(g) + '">' + esc(g) + '</button>'; }).join('') + '</div>' : '';
    $$('#eGroups .chip').forEach(function (c) { c.onclick = function () { e.group = e.group === c.getAttribute('data-g') ? '' : c.getAttribute('data-g'); results(); }; });
    if (!q && !e.group && e.tab === 'Lab') {
      var pop = B.popular.map(function (n) { return B.prices.filter(function (p) { return p.name === n && p.active; })[0]; }).filter(Boolean);
      $('#eRes').innerHTML = pop.length ? '<p class="hint">Most used</p><div class="chips cols">' + pop.map(function (p) {
        return '<button type="button" class="chip" data-id="' + esc(p.id) + '">' + esc(short(p.name)) + '</button>'; }).join('') + '</div>' : '';
      $$('#eRes .chip').forEach(function (c) { c.onclick = function () { add(c.getAttribute('data-id')); }; });
      return;
    }
    var w = q.split(/\s+/).filter(Boolean);
    var list = B.prices.filter(function (p) {
      if (p.type !== e.tab || !p.active || (e.group && p.group !== e.group)) return false;
      var h = (p.name + ' ' + p.aliases + ' ' + p.category + ' ' + p.group).toLowerCase();
      return w.every(function (x) { return h.indexOf(x) >= 0; });
    }).map(function (p) {
      /* best match first: exact short name / alias, then name starts with it, then shorter names */
      var nm = p.name.toLowerCase(), al = p.aliases.toLowerCase().split(/\s*,\s*/), sc = 0;
      if (al.indexOf(q) >= 0 || short(nm) === q) sc += 100;
      if (nm.indexOf(q) === 0) sc += 50;
      if ((' ' + nm).indexOf(' ' + q) >= 0) sc += 20;
      return { p: p, sc: sc - nm.length / 100 };
    }).sort(function (a, b) { return b.sc - a.sc; }).map(function (x) { return x.p; }).slice(0, 80);
    $('#eRes').innerHTML = list.length ? '<div class="res cols">' + list.map(function (p, i) {
      return '<div class="ri' + (i === e.hi ? ' hi' : '') + '" data-id="' + esc(p.id) + '"><div>' + esc(p.name) + '<small>' + esc(p.category) + (p.inHH ? '' : ' · not in HH income') + '</small></div>' +
        '<div class="p">' + (p.regular ? peso(p.regular) : '<span class="hint">Inquire</span>') + '<small>SC/PWD ' + peso(p.senior) + '</small></div></div>'; }).join('') + '</div>'
      : (q ? '<p class="hint">No match. Use “Item not in the list”.</p>' : '');
    $$('#eRes .ri').forEach(function (r) { r.onclick = function () { add(r.getAttribute('data-id')); }; });
  }

  /* Senior / PWD can have their own fees (Price list "Sr" columns); blank means same as regular. */
  function applyFees(l) {
    var sr = E.discountType === 'Senior' || E.discountType === 'PWD', f = l.fees;
    if (!f) return;
    l.readersFee = sr && f.srReadersFee != null ? f.srReadersFee : f.readersFee;
    l.rmtFee = sr && f.srRmtFee != null ? f.srRmtFee : f.rmtFee;
    l.doctorPF = sr && f.srDoctorPF != null ? f.srDoctorPF : f.doctorPF;
  }
  /* Group prices: when the patient has 3 or more lab tests, or any package, tests with a group price use it.
     No senior / PWD discount on group-priced tests, packages and items marked "No senior discount" (e.g. med cert). */
  function groupMode() {
    var labs = E.lines.filter(function (l) { return l.type === 'Lab'; });
    return labs.length >= 3 || labs.some(function (l) { return l.isPackage; });
  }
  function defCharged(l) {
    var d = E.discountType;
    if (d === 'Complimentary') return 0;
    if (d === 'Markup' && E.pct > 0) return Math.round(num(l.price) * (1 + E.pct / 100));
    if (d === 'PctOff' && E.pct > 0) return Math.round(num(l.price) * (1 - E.pct / 100));
    if ((d === 'Senior' || d === 'PWD') && !l.noSenior && !l.grouped) return l.senior;
    return l.price;
  }
  function pctPF(l) { if (num(l.hhPct) > 0) l.doctorPF = r2(num(l.charged) - num(l.charged) * num(l.hhPct) / 100); }
  function reprice() {
    var g = groupMode();
    E.lines.forEach(function (l) {
      if (l.solo == null) return;
      l.grouped = g && l.type === 'Lab' && l.groupPrice > 0;
      l.price = l.grouped ? l.groupPrice : l.solo;
      if (E.discountType !== 'Other' && !l.manual) l.charged = defCharged(l);
      pctPF(l);
    });
  }
  function add(id) {
    var p = B.prices.filter(function (x) { return x.id === id; })[0]; if (!p) return;
    var l = { type: p.type, group: p.group, item: p.name, price: p.regular, solo: p.regular, groupPrice: p.groupPrice, isPackage: p.group === 'Packages',
      noSenior: p.noSenior, hhPct: p.hhPct, senior: p.senior, inHH: p.inHH, showRmt: p.rmtFee > 0,
      sendOut: 0, readersFee: p.readersFee, rmtFee: p.rmtFee, doctorPF: p.doctorPF, pathoFee: p.pathoFee, referralFee: 0,
      reader: '', rmt: '', doctor: '', pathologist: '', referredBy: '',
      fees: { readersFee: p.readersFee, rmtFee: p.rmtFee, doctorPF: p.doctorPF, srReadersFee: p.srReadersFee, srRmtFee: p.srRmtFee, srDoctorPF: p.srDoctorPF } };
    if (p.group === 'Send-out') { l.isCost = true; l.price = l.solo = 0; l.noSenior = true; l.sendOut = p.sendOut || 100; }
    l.charged = defCharged(l); applyFees(l); E.lines.push(l); reprice(); lines();
    toast('Added: ' + short(p.name));
  }
  function custom() {
    var e = E;
    var m = modal('<h2>Item not in the list</h2><p class="hint">Type: <b>' + TL[e.tab] + '</b>. It will be saved to the Price list when you save the entry, so it shows next time.</p>' +
      '<label>Name</label><input id="cN"><label>Regular price</label><input id="cP" inputmode="decimal">' +
      '<div class="grid2" style="margin-top:16px;display:grid;grid-template-columns:1fr 1fr;gap:10px"><button class="btn ghost" id="cX">Cancel</button><button class="btn" id="cOk">Add</button></div>');
    $('#cX', m).onclick = function () { m.remove(); };
    $('#cOk', m).onclick = function () {
      var n = $('#cN', m).value.trim(); if (!n) return toast('Type a name', true);
      var pr = num($('#cP', m).value);
      var l = { custom: true, type: e.tab, group: 'Added items', item: n, price: pr, solo: pr, groupPrice: 0, senior: r2(pr * 0.8), inHH: true, sendOut: 0, readersFee: 0, rmtFee: 0, doctorPF: 0, pathoFee: 0, referralFee: 0, reader: '', rmt: '', doctor: '', pathologist: '', referredBy: '' };
      l.charged = defCharged(l); e.lines.push(l); m.remove(); reprice(); lines();
    };
  }
  function lineHH(l) {
    if (l.isCost) return -num(l.sendOut);
    if (l.inHH === false) return 0;
    return num(l.charged) - num(l.sendOut) - num(l.readersFee) - num(l.rmtFee) - num(l.pathoFee) - num(l.referralFee) - num(l.doctorPF);
  }
  function netText(l) { if (l.isCost) return 'Deducted from HappyHearts: <b>' + peso(-num(l.sendOut)) + '</b>'; return l.inHH === false ? '<span class="tg t-no">Not in HappyHearts income</span>' : 'HappyHearts: <b>' + peso(lineHH(l)) + '</b>'; }
  function fld(i, k, label, v, list) {
    var n = ['charged', 'sendOut', 'readersFee', 'rmtFee', 'pathoFee', 'referralFee', 'doctorPF'].indexOf(k) >= 0;
    return '<div><label>' + label + '</label><input data-i="' + i + '" data-k="' + k + '" value="' + esc(v) + '"' + (n ? ' inputmode="decimal"' : '') + (list ? ' list="czdl-' + list + '"' : '') + '></div>';
  }
  function lines() {
    var e = E, n = B.names;
    $('#eCount').textContent = e.lines.length ? '(' + e.lines.length + ')' : '';
    var dl = ['readers', 'rmts', 'pathologists', 'referrers', 'doctors'].map(function (k) {
      return '<datalist id="czdl-' + k + '">' + (n[k] || []).map(function (x) { return '<option value="' + esc(x) + '">'; }).join('') + '</datalist>'; }).join('');
    $('#eLines').innerHTML = dl + (e.lines.length ? e.lines.map(function (l, i) {
      var f = l.isCost ? fld(i, 'sendOut', 'Amount', l.sendOut)
        : fld(i, 'charged', 'Amount' + (num(l.price) !== num(l.charged) ? ' <span style="font-weight:400">(reg ' + peso(l.price) + ')</span>' : ''), l.charged);
      if (!l.isCost && (l.type === 'Consult' || (l.type === 'Other' && (num(l.doctorPF) || num(l.hhPct))))) f += fld(i, 'doctorPF', 'Doctor’s PF' + (num(l.hhPct) ? ' (' + (100 - num(l.hhPct)) + '%)' : ''), l.doctorPF) + fld(i, 'doctor', 'Doctor', l.doctor, 'doctors');
      if (l.type === 'Procedure' && l.inHH !== false) f += fld(i, 'readersFee', 'Reader’s fee', l.readersFee) +
        (num(l.rmtFee) || l.showRmt ? fld(i, 'rmtFee', 'RMT fee', l.rmtFee) : '');
      if (l.type === 'Histopath') f += fld(i, 'pathoFee', 'Patho fee', l.pathoFee) + fld(i, 'pathologist', 'Pathologist / lab', l.pathologist, 'pathologists') +
        fld(i, 'referralFee', 'Referral fee', l.referralFee) + fld(i, 'referredBy', 'Referred by', l.referredBy, 'referrers');
      var tags = (l.grouped ? ' <span class="tg t-Consult">group price</span>' : '') + ((l.noSenior || l.grouped) && (e.discountType === 'Senior' || e.discountType === 'PWD') ? ' <span class="tg t-Other">no senior discount</span>' : '') +
        (num(l.hhPct) ? ' <span class="tg t-Other">HH ' + num(l.hhPct) + '%</span>' : '') + (l.custom ? ' <span class="tg t-Other">new item</span>' : '') +
        (e.pct > 0 && !l.manual && num(l.price) > 0 && e.discountType === 'Markup' ? ' <span class="tg t-mk">+' + e.pct + '% inpatient</span>' : '') +
        (e.pct > 0 && !l.manual && num(l.price) > 0 && e.discountType === 'PctOff' ? ' <span class="tg t-dc">−' + e.pct + '% off</span>' : '');
      return '<div class="ln"><div class="hd"><span class="tg t-' + l.type + '">' + (l.type === 'Histopath' ? 'Histo' : l.type) + '</span><b>' + esc(l.item) + tags + '</b><button type="button" class="x" data-del="' + i + '" aria-label="Remove">×</button></div>' +
        '<div class="f">' + f + '</div><div class="net" id="czn' + i + '">' + netText(l) + '</div></div>';
    }).join('') : '<p class="hint">Nothing yet. Search on the left (or above on phones) and tap a test.</p>');
    $$('#eLines input[data-k]').forEach(function (inp) {
      inp.addEventListener('input', function () {
        var i = +inp.getAttribute('data-i'), l = e.lines[i], k = inp.getAttribute('data-k'); l[k] = inp.value;
        if (k === 'charged') { l.manual = true; if (num(l.hhPct) > 0) { pctPF(l); var pf = $('#eLines input[data-i="' + i + '"][data-k="doctorPF"]'); if (pf) pf.value = l.doctorPF; } }
        $('#czn' + i).innerHTML = netText(l); sum();
      });
    });
    $$('#eLines [data-del]').forEach(function (b) { b.onclick = function () { e.lines.splice(+b.getAttribute('data-del'), 1); reprice(); lines(); }; });
    sum(); renderNums();
  }
  function sum() {
    var t = { reg: 0, paid: 0, so: 0, pf: 0, rd: 0, rmt: 0, pa: 0, rf: 0, no: 0, hh: 0 };
    E.lines.forEach(function (l) {
      t.reg += num(l.price); t.paid += num(l.charged); t.hh += lineHH(l);
      if (l.inHH === false) { t.no += num(l.charged); return; }
      t.so += num(l.sendOut); t.pf += num(l.doctorPF); t.rd += num(l.readersFee); t.rmt += num(l.rmtFee); t.pa += num(l.pathoFee); t.rf += num(l.referralFee);
    });
    $('#eSum').innerHTML = row('Patient pays', peso(t.paid) + (t.reg !== t.paid ? ' <span style="opacity:.6;font-weight:400">(reg ' + peso(t.reg) + ')</span>' : '')) +
      (t.so ? row('Less send-out cost', peso(-t.so)) : '') + (t.pf ? row('Less doctor’s PF', peso(-t.pf)) : '') +
      (t.rd ? row('Less reader’s fee', peso(-t.rd)) : '') + (t.rmt ? row('Less RMT fee', peso(-t.rmt)) : '') +
      (t.pa ? row('Less patho fee', peso(-t.pa)) : '') + (t.rf ? row('Less referral fee', peso(-t.rf)) : '') +
      (t.no ? row('Not in HH income (US / X-ray / home service)', peso(-t.no)) : '') + row('HappyHearts income', peso(t.hh), 'hh');
  }
  function save() {
    var e = E, b = $('#eSave');
    if (!e.patient.trim()) return toast('Type the patient name', true);
    if (!e.lines.length) return toast('Add at least one test or service', true);
    if (e.discountType === 'PctOff' && !(e.pct > 0)) return toast('Type the discount % (or choose another discount)', true);
    b.disabled = true; b.textContent = 'Saving…';
    var v = { id: e.id, date: e.date, labNo: e.nos.labNo.auto ? '' : e.nos.labNo.v, procNo: e.nos.procNo.auto ? '' : e.nos.procNo.v,
      consultNo: e.nos.consultNo.auto ? '' : e.nos.consultNo.v, patient: e.patient, birthday: e.birthday, age: e.birthday ? ageAt(e.birthday, e.date) : e.age, sex: e.sex, discountType: e.discountType, discountPct: e.pct, remarks: e.remarks,
      lines: e.lines.map(function (l) { return { custom: !!l.custom, hhPct: num(l.hhPct), isCost: !!l.isCost, type: l.type, group: l.group, item: l.item, recordedAs: l.recordedAs, price: num(l.price), charged: num(l.charged), inHH: l.inHH !== false,
        sendOut: num(l.sendOut), readersFee: num(l.readersFee), rmtFee: num(l.rmtFee), doctorPF: num(l.doctorPF), pathoFee: num(l.pathoFee), referralFee: num(l.referralFee),
        reader: l.reader, rmt: l.rmt, doctor: l.doctor, pathologist: l.pathologist, referredBy: l.referredBy }; }) };
    (e.id ? askPin('Save changes to this patient', 'Changing or removing tests in a saved record needs your PIN.') : Promise.resolve({ pin: '' })).then(function (ap) {
    if (!ap) { b.disabled = false; b.textContent = 'Save entry'; return; }
    call('saveVisit', { visit: v, pin: ap.pin }).then(function (r) {
      e.lines.forEach(function (l) { [['reader', 'readers'], ['rmt', 'rmts'], ['pathologist', 'pathologists'], ['referredBy', 'referrers'], ['doctor', 'doctors']].forEach(function (p) {
        var x = String(l[p[0]] || '').trim(); if (x && B.names[p[1]].indexOf(x) < 0) B.names[p[1]].push(x); }); });
      if (r.prices) B.prices = r.prices;
      toast('Saved ' + [r.labNo, r.procNo, r.consultNo].filter(Boolean).join(' · ') + (B.perms.money ? ' · HappyHearts ' + peso(r.hhIncome) : '') + ' · patient counted' + (r.lab ? ' · ' + r.lab : ''), /NOT sent/.test(r.lab || ''));
      E = blank(); viewEntry(); $('#ePat').focus();
    }).catch(function (err) { b.disabled = false; b.textContent = 'Save entry'; fail(err); });
    });
  }

  /* ================================================================ RECORDS */
  function nosText(v) { var t = [v.labNo, v.procNo, v.consultNo].filter(Boolean); return t.length ? ' · ' + esc(t.join(' · ')) : ''; }
  function nosTags(v) { var t = [v.labNo, v.procNo, v.consultNo].filter(Boolean); return t.map(function (x) { return '<span class="tg t-Lab" style="font-size:12px">' + esc(x) + '</span>'; }).join(' '); }
  /* Total of the records listed (not counting void). */
  function recTotal(list) {
    var live = list.filter(function (v) { return v.status !== 'Void' && !v.old; }), pts = {};
    live.forEach(function (v) { pts[v.date + '|' + v.patient.toLowerCase().replace(/[^a-z]/g, '')] = 1; });
    var h = '<div class="card tot2"><b>Total</b>' + row('Records', live.length + (list.length > live.length ? ' (+' + (list.length - live.length) + ' void)' : '')) + row('Patients', Object.keys(pts).length);
    if (B.perms.money) {
      var sumk = function (k) { return live.reduce(function (a, v) { return a + (num(v[k]) || 0); }, 0); };
      h += row('Patients paid', peso(sumk('Collected') || sumk('Gross') - sumk('Discount'))) + row('HappyHearts income', peso(sumk('HHIncome')), 'tot');
    }
    return h + '</div>';
  }
  /* Patient list: one row per patient — date, patient number, name (tests below), amounts. */
  function vlist(list) {
    var money = B.perms.money;
    return '<div class="card" style="padding:8px 12px"><div class="scroll" style="max-height:none"><table class="t plist"><thead><tr><th>Date</th><th>Patient No.</th><th>Patient / tests done</th>' +
      (money ? '<th class="n">Paid</th><th class="n">HappyHearts</th>' : '') + '</tr></thead><tbody>' +
      list.map(function (v) {
        return '<tr class="vc' + (v.status === 'Void' ? ' void' : '') + '" data-id="' + esc(v.id) + '" style="cursor:pointer">' +
          '<td style="white-space:nowrap">' + esc(nd(v.date)) + '</td>' +
          '<td style="white-space:nowrap"><b>' + ([v.labNo, v.procNo, v.consultNo].filter(Boolean).map(esc).join('<br>') || '—') + '</b></td>' +
          '<td><b>' + esc(v.patient) + '</b>' + (v.status === 'Void' ? ' <span class="tg t-no" style="text-decoration:none">' + (v.deletedBy ? 'deleted by ' + esc(v.deletedBy) : 'void') + '</span>' : '') + (v.old ? ' <span class="tg t-Other">old record</span>' : '') + (v.discountType !== 'Regular' ? ' <span class="tg t-Other">' + esc(DL[v.discountType] || v.discountType) + '</span>' : '') +
          '<div class="hint" style="margin:2px 0 0;font-size:13px">' + esc(v.items.map(function (i) { return short(i.item); }).join(', ')) + '</div>' +
          (v.needsReview ? '<div class="warn">Check: ' + esc(v.needsReview) + '</div>' : '') + '</td>' +
          (money ? '<td class="n">' + (v.old ? '—' : peso(v.Collected || v.Gross - v.Discount)) + '</td><td class="n"><b>' + (v.old ? '—' : peso(v.HHIncome)) + '</b></td>' : '') + '</tr>';
      }).join('') + '</tbody></table></div></div>';
  }
  function viewRec() {
    var el = $('#v-rec'), t = B.today;
    REC = REC || { from: t, to: t, q: '' };
    el.innerHTML = '<div class="cz"><div class="card noprint"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><h2 style="margin:0">Patient list</h2><button class="btn ghost" id="rRefresh" style="width:auto;padding:8px 16px">↻ Refresh</button></div><div class="grid2" style="margin-top:10px"><div><label>From</label><input type="date" id="rF" value="' + REC.from + '"></div>' +
      '<div><label>To</label><input type="date" id="rT" value="' + REC.to + '"></div></div>' +
      '<label>Search patient name or reference no. (H, P or C), all dates</label><input id="rQ" value="' + esc(REC.q) + '" placeholder="e.g. Dela Cruz or H26-115"></div><div id="rList"></div></div>';
    var load = function () {
      REC = { from: $('#rF').value, to: $('#rT').value, q: $('#rQ').value }; spin($('#rList'));
      call('listVisits', REC).then(function (l) {
        $('#rList').innerHTML = l.length ? '<p class="hint" style="margin:0 0 8px">' + l.length + ' record(s)' + (l.length === 300 ? ' (first 300)' : '') + '</p>' + vlist(l) + recTotal(l) : '<div class="card"><p class="hint" style="margin:0">No records.</p></div>';
        $$('#rList .vc').forEach(function (c) { c.onclick = function () { openVisit(c.getAttribute('data-id')); }; });
      }).catch(fail);
    };
    var tm; $('#rQ').oninput = function () { clearTimeout(tm); tm = setTimeout(load, 350); };
    $('#rF').onchange = load; $('#rT').onchange = load; $('#rRefresh').onclick = function () { load(); toast('List updated'); }; load();
  }
  function openVisit(id) {
    call('getVisit', { id: id }).then(function (v) {
      var money = B.perms.money && !v.old;
      var rows = v.items.map(function (i) {
        var ex = [];
        if (money) {
          if (i.sendOut) ex.push('send-out ' + peso(i.sendOut));
          if (i.doctorPF) ex.push('doctor ' + peso(i.doctorPF) + (i.doctor ? ' (' + esc(i.doctor) + ')' : ''));
          if (i.readersFee) ex.push('reader ' + peso(i.readersFee) + (i.reader ? ' (' + esc(i.reader) + ')' : ''));
          if (i.rmtFee) ex.push('RMT ' + peso(i.rmtFee) + (i.rmt ? ' (' + esc(i.rmt) + ')' : ''));
          if (i.pathoFee) ex.push('patho ' + peso(i.pathoFee) + (i.pathologist ? ' (' + esc(i.pathologist) + ')' : ''));
          if (i.referralFee) ex.push('referral ' + peso(i.referralFee) + (i.referredBy ? ' (' + esc(i.referredBy) + ')' : ''));
        } else if (i.doctor) ex.push(esc(i.doctor));
        if (!i.inHH) ex.push('not in HH income');
        return '<tr><td><span class="tg t-' + esc(i.type) + '">' + esc(i.type === 'Histopath' ? 'Histo' : i.type) + '</span> ' + esc(i.item) +
          (i.recordedAs && i.recordedAs.toLowerCase() !== i.item.toLowerCase() ? ' <span class="hint">(“' + esc(i.recordedAs) + '”)</span>' : '') +
          (ex.length ? '<div class="hint" style="margin:2px 0 0;font-size:13px">' + ex.join(' · ') + '</div>' : '') + '</td>' +
          (money ? '<td class="n">' + (i.charged || i.price ? peso(i.charged || i.price) : '') + '</td><td class="n">' + (v.source === 'Imported' ? '' : peso(i.hhNet)) + '</td>' : '') + '</tr>';
      }).join('');
      var m = modal('<div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start"><div><h2 style="margin:0">' + esc(v.patient) + '</h2><p class="hint" style="margin:4px 0 0">' +
        esc(nd(v.date)) + nosText(v) + (v.age || v.sex ? ' · ' + esc([v.age, v.sex].filter(Boolean).join('/')) : '') + (v.birthday ? ' · born ' + esc(nd(v.birthday)) : '') + ' · ' + esc(DL[v.discountType] || v.discountType) + '</p></div>' +
        '<button class="btn ghost" id="mX" style="min-height:40px;padding:8px 14px">Close</button></div>' +
        (v.status === 'Void' ? '<div class="warn">' + (v.deletedBy ? 'DELETED by ' + esc(v.deletedBy) + (v.deletedAt ? ' on ' + esc(v.deletedAt) : '') + (v.deleteReason ? ' · reason: ' + esc(v.deleteReason) : '') : 'VOID') + '. Not counted in the census or patient count.</div>' : '') + (v.needsReview ? '<div class="warn">Check: ' + esc(v.needsReview) + '</div>' : '') +
        '<div class="cz"><table class="t" style="margin-top:12px"><thead><tr><th>Test / service</th>' + (money ? '<th class="n">Charged</th><th class="n">HH</th>' : '') + '</tr></thead><tbody>' + rows + '</tbody></table>' +
        (money ? '<div style="margin-top:12px">' + row('Total at regular price', peso(v.Gross)) + (v.Discount ? row('Discount', peso(-v.Discount)) : '') + row('Patient paid', peso(v.Collected || v.Gross - v.Discount)) +
          (v.SendOut ? row('Send-out', peso(-v.SendOut)) : '') + (v.DoctorPF ? row('Doctor’s PF', peso(-v.DoctorPF)) : '') + (v.ReadersFee ? row('Reader’s fee', peso(-v.ReadersFee)) : '') +
          (v.RMTFee ? row('RMT fee', peso(-v.RMTFee)) : '') + (v.PathoFee ? row('Patho fee', peso(-v.PathoFee)) : '') + (v.ReferralFee ? row('Referral fee', peso(-v.ReferralFee)) : '') +
          (v.NotInHH ? row('Not in HH income (US / X-ray / home service)', peso(-v.NotInHH)) : '') + row('HappyHearts income', peso(v.HHIncome), 'tot') + '</div>' : '') + '</div>' +
        (v.remarks ? '<p><b>Remarks:</b> ' + esc(v.remarks) + '</p>' : '') +
        '<p class="hint">Encoded by ' + esc(v.encodedBy || '—') + (v.source === 'Imported' ? ' · from the old Excel list' : '') + (v.old ? ' · old record: kept as a patient record only, not in the census or income' : '') + '</p>' +
        (v.closed ? '<p class="warn">Closed year (archived): view only.</p>' : '') + (B.perms.money && v.status !== 'Void' && !v.old && !v.closed ? '<div style="display:grid;grid-template-columns:' + (B.perms.edit ? '1fr 1fr' : '1fr') + ';gap:10px;margin-top:12px"><button class="btn ghost" id="mDel" style="color:#b3261e;border-color:#f3c7cc">Delete patient</button>' +
          (B.perms.edit ? '<button class="btn" id="mEdit">Edit</button>' : '') + '</div>' : ''));
      $('#mX', m).onclick = function () { m.remove(); };
      if ($('#mEdit', m)) $('#mEdit', m).onclick = function () {
        m.remove(); E = blank();
        var nos = blankNos(); NOS.forEach(function (n) { if (v[n[0]]) nos[n[0]] = { v: v[n[0]], auto: false, fixed: n[0] === 'labNo' && !!B.registry }; });
        Object.assign(E, { id: v.id, date: v.date, nos: nos, birthday: v.birthday || '', patient: v.patient, age: v.age, sex: v.sex, discountType: 'Other', remarks: v.remarks.replace(/\s*\[edited by[^\]]*\]/g, '') });
        E.lines = v.items.map(function (i) {
          var p = B.prices.filter(function (x) { return x.name === i.item; })[0];
          return { isCost: i.group === 'Send-out', type: i.type, group: i.group, item: i.item, recordedAs: i.recordedAs, price: i.price, senior: p ? p.senior : r2(i.price * 0.8), inHH: i.inHH,
            charged: v.source === 'Imported' ? i.price : i.charged, sendOut: i.sendOut, readersFee: i.readersFee, rmtFee: i.rmtFee, doctorPF: i.doctorPF,
            pathoFee: i.pathoFee, referralFee: i.referralFee, reader: i.reader, rmt: i.rmt, doctor: i.doctor, pathologist: i.pathologist, referredBy: i.referredBy };
        });
        window.HHC.show('entry');
        if (v.source === 'Imported') toast('Old Excel record: check each amount and send-out before saving.', true);
      };
      if ($('#mDel', m)) $('#mDel', m).onclick = function () {
        var d = modal('<h2>Delete patient entry</h2><p>' + esc(v.patient) + ' · ' + esc(nd(v.date)) + nosText(v) + '</p>' +
          '<p class="hint">Use this for a wrong entry. It is removed from the census, income and patient count, but kept in the sheet with your name, the date and the reason. Its patient number is not used again.</p>' +
          '<label>Reason</label><input id="dR" placeholder="e.g. duplicate entry, wrong patient">' +
          '<label>Your login PIN</label><input id="dP" type="password" inputmode="numeric" autocomplete="off" maxlength="8">' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:16px"><button class="btn ghost" id="dX">Cancel</button><button class="btn" id="dOk" style="background:#b3261e">Delete</button></div>');
        $('#dX', d).onclick = function () { d.remove(); };
        $('#dOk', d).onclick = function () {
          var why = $('#dR', d).value.trim(), pin = $('#dP', d).value.trim();
          if (!why) return toast('Type the reason', true);
          if (!/^\d{4,8}$/.test(pin)) return toast('Type your 4–8 digit PIN', true);
          d.remove(); m.remove(); toast('Deleting ' + v.patient + '…');
          call('deleteVisit', { id: v.id, reason: why, pin: pin }).then(function (r) { toast('Deleted. Recorded under your name.' + (r && r.lab ? ' ' + r.lab : '')); viewRec(); })
            .catch(function (e) { fail(e); viewRec(); });
        };
      };
    }).catch(fail);
  }

  /* ================================================================ CENSUS */
  function viewCen() {
    var el = $('#v-cen'), t = B.today;
    REP = REP || { tab: 'rep', month: t.slice(0, 7), mode: +t.slice(8) <= 15 ? 'c1' : 'c2', from: t, to: t, old: false };
    var startYm = (B.censusStart || '2026-12-01').slice(0, 7);
    el.innerHTML = '<div class="cz"><div class="card noprint"><div class="seg2" style="margin-bottom:10px"><button class="chip' + (!REP.old ? ' on' : '') + '" data-old="0">Census</button>' +
      '<button class="chip' + (REP.old ? ' on' : '') + '" data-old="1">Old records (before ' + esc(nd(B.censusStart || '2026-12-01')) + ')</button></div><div id="cTop"></div></div><div id="cBody"></div></div>';
    $$('#v-cen [data-old]').forEach(function (b) { b.onclick = function () { REP.old = b.getAttribute('data-old') === '1'; REP.month = REP.old ? '2026-11' : t.slice(0, 7); REP.mode = 'month'; viewCen(); }; });
    $('#cTop').innerHTML = '<div class="seg2" id="pMode"><button class="chip" data-m="today">Today</button><button class="chip" data-m="week">This week</button><button class="chip" data-m="c1">1–15</button><button class="chip" data-m="c2">16–end</button>' +
      '<button class="chip" data-m="month">Whole month</button><button class="chip" data-m="custom">Custom</button></div>' +
      '<div class="grid2 cz-ctl" style="margin-top:6px"><div><label>Month</label><input type="month" id="pMonth" value="' + REP.month + '"' + (REP.old ? ' max="' + startYm + '"' : ' min="' + startYm + '"') + '></div><div style="display:flex;align-items:flex-end;gap:8px"><button class="btn" id="pRefresh" style="flex:1">↻ Refresh</button><button class="btn ghost" style="flex:1" onclick="window.print()">Print / PDF</button></div></div>' +
      '<div class="grid2" id="pCustom" hidden><div><label>From</label><input type="date" id="pF" value="' + REP.from + '"></div><div><label>To</label><input type="date" id="pT" value="' + REP.to + '"></div></div>';
    var run = function () {
      var ym = REP.month, f, to;
      if (REP.mode === 'today') f = to = t;
      else if (REP.mode === 'week') { var dd = new Date(t + 'T00:00:00'); dd.setDate(dd.getDate() - (dd.getDay() + 6) % 7); f = dd.getFullYear() + '-' + ('0' + (dd.getMonth() + 1)).slice(-2) + '-' + ('0' + dd.getDate()).slice(-2); to = t; }
      else if (REP.mode === 'c1') { f = ym + '-01'; to = ym + '-15'; }
      else if (REP.mode === 'c2') { f = ym + '-16'; to = lastDay(ym); } else if (REP.mode === 'month') { f = ym + '-01'; to = lastDay(ym); } else { f = REP.from; to = REP.to; }
      $$('#pMode .chip').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-m') === REP.mode); });
      $('#pCustom').hidden = REP.mode !== 'custom'; $('#pMonth').disabled = REP.mode === 'today' || REP.mode === 'week' || REP.mode === 'custom';
      spin($('#cBody')); call('report', { from: f, to: to, old: REP.old }).then(report).catch(fail);
    };
    $$('#pMode .chip').forEach(function (b) { b.onclick = function () { REP.mode = b.getAttribute('data-m'); run(); }; });
    $('#pMonth').onchange = function () { if (this.value) REP.month = this.value; run(); };
    $('#pRefresh').onclick = function () { run(); toast('Census updated'); };
    $('#pF').onchange = function () { REP.from = this.value; run(); };
    $('#pT').onchange = function () { REP.to = this.value; run(); };
    run();
  }
  function people(title, list, total) {
    return '<div class="card"><h2>' + title + '</h2>' + row('Total', peso(total), 'tot') +
      (list && list.length ? list.map(function (d) { return row(esc(d.name), peso(d.amount)); }).join('') : '<p class="hint">None</p>') + '</div>';
  }
  function report(c) {
    if (c.old) c.money = false;   /* old records: patient census only, money details hidden */
    var T = c.totals, h = '<h2 style="margin:0 0 12px">' + esc(range(c.from, c.to)) + (c.old ? ' · old records (patients and tests only)' : '') + '</h2>';
    if (!c.old && c.from > c.to) h += '<p class="hint">The census starts on ' + esc(nd(c.start)) + '. Use “Old records” for earlier months.</p>';
    if (c.money) {
      var totalCard = '<div class="card tot2"><div><b>HappyHearts total income</b> · ' + esc(range(c.from, c.to)) + '</div><div class="big">' + peso(T.TotalIncome) + '</div>' +
        row('Laboratory (after send-out)', peso(T.LabNet)) + row('Consultations (clinic share)', peso(T.ConsultNet)) +
        row('ECG / 2D Echo (after reader &amp; RMT)', peso(T.ProcedureNet)) + row('Histopath (after patho &amp; referral)', peso(T.HistoNet)) +
        (T.OtherNet ? row('Other services (clearances, certificates)', peso(T.OtherNet)) : '') +
        row('Misc income (not from patient entries)', peso(T.OtherIncome)) +
        row('Less expenses deducted from HH', peso(-T.ExpDeducted)) + row('Net income', peso(T.NetIncome), 'tot') +
        '<div style="margin-top:12px;padding-top:6px;border-top:2px dashed var(--line)"><div class="hint" style="margin:0 0 4px">Separate, not included in the total above</div>' +
        row('Ultrasound collections', peso(T.Ultrasound)) + row('X-ray collections', peso(T.Xray)) + row('Ultrasound + X-ray', peso(T.Ultrasound + T.Xray)) +
        row('Less RDT fees / ultrasound &amp; X-ray expenses', peso(-T.ExpUSXR)) + row('Ultrasound + X-ray net', peso(T.USXRNet), 'tot') + '</div></div>';
    }
    var PB = c.patientsBy || {}, st2 = function (big, label, sub) { return '<div class="stat"><b>' + esc(big) + '</b><span>' + label + '</span>' + (sub ? '<div class="hint" style="margin:4px 0 0;font-size:12px">' + sub + '</div>' : '') + '</div>'; };
    h += '<div class="stats5">' + st2(c.patients, 'Total patients', 'each patient counted once a day') +
      st2(PB.Lab || 0, 'Laboratory patients', c.counts.Lab + ' lab test' + (c.counts.Lab === 1 ? '' : 's')) +
      st2(PB.Consult || 0, 'Consultation patients', c.counts.Consult + ' consult' + (c.counts.Consult === 1 ? '' : 's')) +
      st2(PB.ProcHisto || 0, 'Procedure &amp; histopath patients', c.counts.Procedure + ' procedure' + (c.counts.Procedure === 1 ? '' : 's') + ' · ' + c.counts.Histopath + ' histopath') +
      (c.money ? st2(peso(T.Expenses), 'Expenses', 'from HH ' + peso(T.ExpDeducted) + ' · from US / X-ray ' + peso(T.ExpUSXR) + ' · out of pocket ' + peso(T.ExpOutOfPocket)) : st2((PB.Other || 0), 'Other services patients', '')) + '</div>' +
      '<p class="hint" style="margin:-8px 0 14px">A patient with both a lab test and a procedure is counted in both boxes, but only once in Total patients.</p>';
    if (c.money) {
      var g = function (type) { return c.groups.filter(function (x) { return x.type === type; }); };
      var gt = function (list, feeLabel) {
        return list.length ? '<table class="t" style="margin-top:10px"><thead><tr><th></th><th class="n">No.</th><th class="n">Collected</th><th class="n">' + feeLabel + '</th><th class="n">HH</th></tr></thead><tbody>' +
          list.map(function (x) { return '<tr><td>' + esc(x.name) + (x.inHH ? '' : ' <span class="tg t-no">not in HH</span>') + '</td><td class="n">' + x.count + '</td><td class="n">' + peso(x.charged) + '</td><td class="n">' + (x.inHH ? peso(x.fees) : '—') + '</td><td class="n">' + peso(x.hhNet) + '</td></tr>'; }).join('') + '</tbody></table>' : '';
      };
      h += '<div class="cols2"><div class="card"><h2>Collections</h2>' + row('Total at regular price', peso(T.Gross)) + row('Discounts (senior, PWD, free, custom)', peso(-T.Discount)) +
        row('Collected from patients', peso(T.Collected), 'tot') + row('Send-out costs (lab)', peso(-T.SendOut)) +
        row('Not in HH income (ultrasound, X-ray, home service)', peso(T.NotInHH)) +
        (c.notInHH && c.notInHH.length ? c.notInHH.map(function (d) { return row('&nbsp;&nbsp;· ' + esc(d.name), peso(d.amount)); }).join('') : '') + '</div>' +
        '<div class="card"><h2>Consultations</h2>' + row('Doctor’s PF', peso(T.DoctorPF)) + row('HappyHearts share', peso(T.ConsultNet), 'tot') + gt(g('Consult'), 'Doctor') +
        (c.doctors.length ? '<p class="hint" style="margin-top:12px">Doctor’s PF by doctor</p>' + c.doctors.map(function (d) { return row(esc(d.name), peso(d.amount)); }).join('') : '') + '</div></div>';
      h += '<div class="cols2"><div class="card"><h2>Procedures</h2>' + row('Reader’s fees', peso(T.ReadersFee)) + row('RMT fees', peso(T.RMTFee)) + row('HappyHearts share (ECG / 2D Echo)', peso(T.ProcedureNet), 'tot') +
        gt(g('Procedure'), 'Reader + RMT') +
        '</div>' +
        '<div class="card"><h2>Misc income</h2>' + row('Total misc income', peso(T.OtherIncome), 'tot') +
        (c.otherByCategory.length ? c.otherByCategory.map(function (d) { return row(esc(d.name), peso(d.amount)); }).join('') : '<p class="hint">None in this period.</p>') +
        '<p class="hint">Encoded in the <b>Misc</b> tab. Included in total income, not in the patient count.</p></div>' +
        '<div class="card"><h2>Expenses</h2>' + row('Deducted from HH income', peso(T.ExpDeducted)) + row('Deducted from ultrasound / X-ray (RDT fees)', peso(T.ExpUSXR)) + row('Out of pocket / c/o (not deducted)', peso(T.ExpOutOfPocket)) +
        row('Total expenses', peso(T.Expenses), 'tot') +
        (c.expByCategory.length ? c.expByCategory.map(function (d) { return row(esc(d.name), peso(d.amount)); }).join('') : '<p class="hint">None in this period.</p>') + '</div>' +
        '<div class="card"><h2>Histopathology</h2>' + row('Collected', peso(g('Histopath').reduce(function (a, x) { return a + x.charged; }, 0))) + row('Patho fee', peso(-T.PathoFee)) +
        row('Referral fee', peso(-T.ReferralFee)) + row('HappyHearts earnings', peso(T.HistoNet), 'tot') +
        (c.pathologists.length ? '<p class="hint" style="margin-top:12px">Patho fee by pathologist</p>' + c.pathologists.map(function (d) { return row(esc(d.name), peso(d.amount)); }).join('') : '') +
        (c.referrers.length ? '<p class="hint" style="margin-top:12px">Referral fee by referrer</p>' + c.referrers.map(function (d) { return row(esc(d.name), peso(d.amount)); }).join('') : '') + '</div></div>';
    }
    h += '<div class="card"><h2>Tests &amp; services done</h2>' + (c.items.length ? '<div class="scroll"><table class="t"><thead><tr><th>Item</th><th class="n">No.</th>' + (c.money ? '<th class="n">Collected</th><th class="n">HH</th>' : '') + '</tr></thead><tbody>' +
      c.items.map(function (i) { return '<tr><td><span class="tg t-' + i.type + '">' + (i.type === 'Histopath' ? 'Histo' : i.type) + '</span> ' + esc(i.item) + '</td><td class="n">' + i.count + '</td>' +
        (c.money ? '<td class="n">' + (i.charged ? peso(i.charged) : '—') + '</td><td class="n">' + (i.inHH ? (i.hhNet ? peso(i.hhNet) : '—') : '<span class="tg t-no">not in HH</span>') + '</td>' : '') + '</tr>'; }).join('') + '</tbody></table></div>' +
      '' : '<p class="hint">No entries in this period.</p>') + '</div>';
    if (c.daily.length) h += '<div class="card"><h2>Daily breakdown</h2><div class="scroll"><table class="t"><thead><tr><th>Date</th><th class="n">Patients</th><th class="n">Lab</th><th class="n">Consult</th><th class="n">Proc</th><th class="n">Histo</th>' +
      (c.money ? '<th class="n">HH income</th><th class="n">Misc income</th><th class="n">Expenses (ded.)</th><th class="n">Net</th><th class="n">Doctor PF</th><th class="n">Reader + RMT</th><th class="n">US / X-ray</th>' : '') + '</tr></thead><tbody>' +
      c.daily.map(function (d) { return '<tr><td style="white-space:nowrap">' + esc(sd(d.date)) + '</td><td class="n">' + d.patients + '</td><td class="n">' + d.Lab + '</td><td class="n">' + d.Consult + '</td><td class="n">' + d.Procedure + '</td><td class="n">' + d.Histopath + '</td>' +
        (c.money ? '<td class="n">' + peso(d.HHIncome) + '</td><td class="n">' + peso(d.OtherIncome) + '</td><td class="n">' + peso(-d.ExpDeducted) + '</td><td class="n"><b>' + peso(d.NetIncome) + '</b></td><td class="n">' + peso(d.DoctorPF) + '</td><td class="n">' + peso(d.ReadersFee + d.RMTFee) + '</td><td class="n">' + peso(d.NotInHH) + '</td>' : '') + '</tr>'; }).join('') + '</tbody></table></div></div>';
    if (c.money) h += totalCard;
    $('#cBody').innerHTML = h;
  }

  /* ---------- price list ---------- */
  /* Price list: type the new amount straight in the table; it saves when you leave the box. Blank senior fee = same as regular. */
  var PCOLS = {
    Lab: [['regular', 'Solo price'], ['groupPrice', 'Group price (3+ tests / package)'], ['senior', 'Senior / PWD (solo)'], ['noSenior', 'No senior discount', 'chk']],
    Other: [['regular', 'Regular price'], ['senior', 'Senior / PWD price'], ['sendOut', 'Send-out cost (send-out item)'], ['doctorPF', 'Doctor PF'], ['hhPct', 'HH % of amount'], ['noSenior', 'No senior discount', 'chk']],
    Consult: [['regular', 'Regular price'], ['senior', 'Senior / PWD price'], ['doctorPF', 'Doctor PF (regular)'], ['srDoctorPF', 'Doctor PF (senior)']],
    Procedure: [['regular', 'Regular price'], ['senior', 'Senior / PWD price'], ['readersFee', 'Reader (regular)'], ['rmtFee', 'RMT (regular)'], ['srReadersFee', 'Reader (senior)'], ['srRmtFee', 'RMT (senior)']],
    Histopath: [['regular', 'Regular price'], ['senior', 'Senior / PWD price'], ['pathoFee', 'Patho fee']]
  };
  function shares(p) {
    if (!p.inHH) return ['not in HH', 'not in HH'];
    if (p.hhPct > 0) return [peso(p.regular * p.hhPct / 100), peso(p.senior * p.hhPct / 100)];
    var sv = function (k) { return p['sr' + k.charAt(0).toUpperCase() + k.slice(1)] != null ? p['sr' + k.charAt(0).toUpperCase() + k.slice(1)] : p[k]; };
    var reg = p.regular - p.sendOut - p.readersFee - p.rmtFee - p.doctorPF - p.pathoFee;
    var sen = p.senior - p.sendOut - sv('readersFee') - sv('rmtFee') - sv('doctorPF') - p.pathoFee;
    return [peso(reg), peso(sen)];
  }
  /* Settings (admin only): weekly backup and "Close the year" (two confirmations + PIN). */
  function viewArchive(box) {
    spin(box);
    call('archiveInfo').then(function (a) {
      var nextYear = String(+a.thisYear + 1);
      box.innerHTML = '<div class="card"><h2>Backups &amp; closing the year</h2>' +
        row('Weekly backup (Sunday night)', a.autoBackup ? 'On' : '<span style="color:#b3261e">Off — run censusSetup in Apps Script</span>') +
        row('Last backup', esc(a.lastBackup || 'none yet')) +
        '<button class="btn ghost" id="bkNow" style="margin-top:10px">Back up now</button>' +
        '<hr style="border:0;border-top:1px solid var(--line);margin:18px 0 12px">' +
        '<p class="hint" style="margin:0 0 8px">Closing a finished year moves its patient entries, misc income and expenses into a separate archive sheet, so the app stays fast. ' +
        'They still show in the Census, Patient list and patient search, but can no longer be edited. A backup is made first.</p>' +
        (a.archived.length ? row('Closed years', esc(a.archived.join(', '))) : '') +
        (a.canClose.length ? '<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;margin-top:8px"><div style="flex:1 1 200px"><label>Year to close</label><select id="cyY">' +
          a.canClose.map(function (y) { return '<option value="' + y.year + '">' + y.year + ' (' + y.visits + ' entries)</option>'; }).join('') + '</select></div>' +
          '<button class="btn" id="cyGo" style="background:#b3261e;flex:0 0 auto">Close this year…</button></div>'
          : '<p class="hint">Nothing to close yet. ' + esc(a.thisYear) + ' can be closed starting January 1, ' + nextYear + '.</p>') + '</div>';
      $('#bkNow', box).onclick = function () {
        askPin('Back up now', 'Makes a full copy of the spreadsheet in the “HappyHearts Main Backups” folder.').then(function (ap) {
          if (!ap) return; toast('Backing up…');
          call('backupNow', { pin: ap.pin }).then(function (r) { toast('Backup saved: ' + r.name); viewArchive(box); }).catch(fail);
        });
      };
      if ($('#cyGo', box)) $('#cyGo', box).onclick = function () {
        var y = $('#cyY', box).value, info = a.canClose.filter(function (x) { return x.year === y; })[0];
        var d1 = modal('<h2>Close ' + esc(y) + '?</h2><p>' + info.visits + ' patient entries from ' + esc(y) + ', with their misc income and expenses, will move to the archive sheet “HappyHearts Main Archive ' + esc(y) + '”.</p>' +
          '<p class="hint">You can still view them in the Census and Patient list, but you can no longer edit or delete them.</p>' +
          '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:16px"><button class="btn ghost" id="c1X">Cancel</button><button class="btn" id="c1Ok" style="background:#b3261e">Yes, continue</button></div>');
        $('#c1X', d1).onclick = function () { d1.remove(); };
        $('#c1Ok', d1).onclick = function () {
          d1.remove();
          var d2 = modal('<h2 style="color:#b3261e">Are you really sure?</h2><p>This is the last check. After this, ' + esc(y) + ' is closed and the app cannot reopen it (the records stay safe in the archive sheet and the backup).</p>' +
            '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:16px"><button class="btn ghost" id="c2X">No, go back</button><button class="btn" id="c2Ok" style="background:#b3261e">Yes, close ' + esc(y) + '</button></div>');
          $('#c2X', d2).onclick = function () { d2.remove(); };
          $('#c2Ok', d2).onclick = function () {
            d2.remove();
            askPin('Close ' + y, 'Type your login PIN to close the year.').then(function (ap) {
              if (!ap) return; toast('Closing ' + y + '… this can take a minute');
              call('closeYear', { year: y, confirm: 'CLOSE ' + y, pin: ap.pin }).then(function (r) {
                toast('Closed ' + r.year + ': ' + r.visits + ' entries, ' + r.other + ' misc income, ' + r.expenses + ' expenses moved to the archive.');
                viewArchive(box);
              }).catch(fail);
            });
          };
        };
      };
    }).catch(function (e) {
      box.innerHTML = '<div class="card"><h2>Backups &amp; closing the year</h2><p class="warn">Not available yet: ' + esc((e && e.message) || e) +
        '</p><p class="hint">Update Census.gs in the Main Apps Script, run censusSetup once, then Deploy → Manage deployments → Edit → New version.</p></div>';
    });
  }
  function viewPl(target) {
    var el = $(target || '#v-pl'); if (!el) return;
    PL.pin = '';   /* locked again every time the price list is opened */
    PL.labOnly = !B.perms.prices;   /* medtech: laboratory prices, view only */
    el.innerHTML = '<div class="cz"><div class="card"><h2>' + (PL.labOnly ? 'Laboratory prices' : 'Price list') + '</h2><div id="plTop"></div></div><div id="plBody"></div><div id="plArch"></div></div>';
    priceList();
    var me = window.HHC.user && window.HHC.user();
    if (target === '#setPl' && me && me.role === 'admin') viewArchive($('#plArch'));
  }
  function priceList() {
    var allowed = !!B.perms.prices, can = allowed && !!PL.pin;   /* editing needs the PIN once (Unlock) */
    if (PL.labOnly) PL.type = 'Lab';
    PL.type = PL.type || 'Lab';
    $('#plTop').innerHTML = (PL.labOnly ? '' : '<div class="seg2">' + ['Lab', 'Procedure', 'Histopath', 'Consult', 'Other'].map(function (t) { return '<button type="button" class="chip' + (PL.type === t ? ' on' : '') + '" data-pt="' + t + '">' + TL[t] + '</button>'; }).join('') + '</div>') +
      '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:10px"><input id="plQ" placeholder="Search" value="' + esc(PL.q) + '" style="flex:1 1 220px">' +
      (can ? '<button class="btn" id="plNew">+ Add ' + (PL.labOnly ? 'lab test' : 'item') + '</button>' : '') +
      (allowed && !can ? '<button class="btn" id="plUnlock" style="background:#b3261e">🔒 Unlock to edit</button>' : '') +
      (can ? '<button class="btn ghost" id="plLock">🔓 Lock</button>' : '') + '</div>' +
      '<p class="hint">' + (can ? 'Type a new amount in the table. It saves by itself when you click away (you’ll see “Saved ✓”). Leave a senior fee blank if it’s the same as regular. These are defaults: amounts can still be changed on each entry.' : allowed ? 'Locked. Tap “Unlock to edit” and type your PIN to change prices.' : 'Only Admin and Secretary can change prices.') + '</p>';
    $$('#plTop [data-pt]').forEach(function (b) { b.onclick = function () { PL.type = b.getAttribute('data-pt'); priceList(); }; });
    var draw = function () {
      PL.q = $('#plQ').value; var w = PL.q.toLowerCase().split(/\s+/).filter(Boolean), cols = PCOLS[PL.type];
      var list = B.prices.filter(function (p) { if (p.type !== PL.type) return false; var h = (p.name + ' ' + p.aliases + ' ' + p.category + ' ' + p.group).toLowerCase(); return w.every(function (x) { return h.indexOf(x) >= 0; }); });
      $('#plBody').innerHTML = '<div class="card"><div class="scroll" style="max-height:70vh"><table class="t pl"><thead><tr><th>Item</th>' + cols.map(function (c) { return '<th class="n">' + c[1] + '</th>'; }).join('') +
        '<th class="n">Clinic share (reg)</th><th class="n">Clinic share (senior)</th>' + (can ? '<th></th>' : '') + '</tr></thead><tbody>' +
        list.map(function (p) {
          var sh = shares(p);
          return '<tr class="' + (p.active ? '' : 'void') + '" data-id="' + esc(p.id) + '"><td class="nm">' + esc(p.name) + '<div class="hint" style="margin:2px 0 0;font-size:12px">' + esc(p.category) + (p.inHH ? '' : ' · not in HH income') + '</div></td>' +
            cols.map(function (c) {
              if (c[2] === 'chk') return '<td class="n"><input type="checkbox" data-k="' + c[0] + '" style="width:20px;min-height:20px"' + (p[c[0]] ? ' checked' : '') + (can ? '' : ' disabled') + '></td>';
              var v = p[c[0]] == null || (c[0] === 'groupPrice' || c[0] === 'hhPct') && !p[c[0]] ? '' : p[c[0]];
              return '<td class="n">' + (can ? '<input data-k="' + c[0] + '" inputmode="decimal" value="' + esc(v) + '"' + (/^sr/.test(c[0]) ? ' placeholder="same"' : '') + '>' : (v === '' ? 'same' : peso(v))) + '</td>';
            }).join('') +
            '<td class="n sh1">' + sh[0] + '</td><td class="n sh2">' + sh[1] + '</td>' + (can ? '<td class="n"><button class="chip" data-more>More</button> <span class="saved"></span></td>' : '') + '</tr>';
        }).join('') + '</tbody></table></div>' + (list.length ? '' : '<p class="hint">No items.</p>') + '</div>';
      if (!can) return;
      $$('#plBody tr[data-id]').forEach(function (tr) {
        var p = B.prices.filter(function (x) { return x.id === tr.getAttribute('data-id'); })[0];
        $('[data-more]', tr).onclick = function () { editPrice(p.id); };
        $$('input[data-k]', tr).forEach(function (inp) {
          inp.addEventListener('change', function () {
            var k = inp.getAttribute('data-k'), raw = inp.type === 'checkbox' ? '' : inp.value.trim();
            if (raw !== '' && !isFinite(parseFloat(raw))) { toast('Numbers only', true); return; }
            var it = Object.assign({}, p); it[k] = inp.type === 'checkbox' ? inp.checked : raw === '' ? (/^sr/.test(k) ? null : 0) : num(raw);
            if (k === 'noSenior' && !inp.checked) it.senior = '';
            var flag = $('.saved', tr); flag.textContent = 'Saving…';
            call('savePrice', { item: it, pin: PL.pin }).then(function (list) {
              B.prices = list; p = list.filter(function (x) { return x.id === it.id; })[0] || p;
              var sh = shares(p); $('.sh1', tr).innerHTML = sh[0]; $('.sh2', tr).innerHTML = sh[1]; flag.textContent = 'Saved ✓';
              setTimeout(function () { if (flag.textContent === 'Saved ✓') flag.textContent = ''; }, 2500);
            }).catch(function (e) { flag.textContent = ''; fail(e); });
          });
          inp.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') inp.blur(); });
        });
      });
    };
    var tm; $('#plQ').oninput = function () { clearTimeout(tm); tm = setTimeout(draw, 200); };
    if (can) $('#plNew').onclick = function () { editPrice(null); };
    if ($('#plUnlock')) $('#plUnlock').onclick = function () {
      askPin('Unlock price list', 'Changing prices needs your PIN. It stays unlocked until you leave this page.').then(function (ap) {
        if (!ap) return;
        call('checkPin', { pin: ap.pin }).then(function () { PL.pin = ap.pin; priceList(); toast('Price list unlocked'); }).catch(fail);
      });
    };
    if ($('#plLock')) $('#plLock').onclick = function () { PL.pin = ''; priceList(); };
    draw();
  }
  function editPrice(id) {
    var p = id ? B.prices.filter(function (x) { return x.id === id; })[0] : { type: 'Lab', group: '', category: '', name: '', regular: 0, senior: '', sendOut: 0, readersFee: 0, rmtFee: 0, doctorPF: 0, pathoFee: 0, groupPrice: '', hhPct: '', noSenior: false, srReadersFee: null, srRmtFee: null, srDoctorPF: null, inHH: true, aliases: '', active: true };
    var f = function (k, l, dec) { return '<div><label>' + l + '</label><input id="pe_' + k + '" value="' + esc(p[k]) + '"' + (dec ? ' inputmode="decimal"' : '') + '></div>'; };
    var g = 'display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 12px';
    var m = modal('<h2>' + (id ? 'Edit price' : 'New item') + '</h2>' + f('name', 'Name') +
      '<div style="' + g + '"><div><label>Type</label><select id="pe_type">' + (PL.labOnly ? ['Lab'] : B.types).map(function (t) { return '<option' + (t === p.type ? ' selected' : '') + '>' + t + '</option>'; }).join('') + '</select></div>' + f('group', 'Group (e.g. X-ray, Cardio)') + '</div>' +
      f('category', 'Category') + '<div style="' + g + '">' + f('regular', 'Regular price', 1) + f('senior', 'Senior / PWD price', 1) + '</div>' +
      '<p class="hint" style="margin:14px 0 0">Fees taken out of each entry. HappyHearts gets the rest. Leave a senior fee blank if it’s the same as regular.</p>' +
      '<div style="' + g + '">' + f('sendOut', 'Send-out cost', 1) + f('pathoFee', 'Patho fee', 1) + f('doctorPF', 'Doctor’s PF', 1) + f('srDoctorPF', 'Doctor’s PF (senior)', 1) +
        f('readersFee', 'Reader’s fee', 1) + f('srReadersFee', 'Reader’s fee (senior)', 1) + f('rmtFee', 'RMT fee', 1) + f('srRmtFee', 'RMT fee (senior)', 1) + '</div>' +
      '<div style="' + g + '">' + f('groupPrice', 'Group price (3+ lab tests / package)', 1) + f('hhPct', 'HH % of amount (e.g. 20 for clearances)', 1) + '</div>' +
      f('aliases', 'Other names for search (comma separated)') +
      '<label style="display:flex;gap:8px;align-items:center;color:var(--ink)"><input type="checkbox" id="pe_noSenior" style="width:22px;min-height:22px"' + (p.noSenior ? ' checked' : '') + '> No senior / PWD discount</label>' +
      '<label style="display:flex;gap:8px;align-items:center;color:var(--ink)"><input type="checkbox" id="pe_inHH" style="width:22px;min-height:22px"' + (p.inHH ? ' checked' : '') + '> Counts in HappyHearts income</label>' +
      '<label style="display:flex;gap:8px;align-items:center;color:var(--ink)"><input type="checkbox" id="pe_active" style="width:22px;min-height:22px"' + (p.active ? ' checked' : '') + '> Active (shows in Entry)</label>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:16px"><button class="btn ghost" id="peX">Cancel</button><button class="btn" id="peOk">Save</button></div>');
    $('#peX', m).onclick = function () { m.remove(); };
    $('#peOk', m).onclick = function () {
      var it = { id: id, type: $('#pe_type', m).value, inHH: $('#pe_inHH', m).checked, active: $('#pe_active', m).checked, noSenior: $('#pe_noSenior', m).checked,
        groupPrice: $('#pe_groupPrice', m).value, hhPct: $('#pe_hhPct', m).value };
      ['name', 'group', 'category', 'regular', 'senior', 'sendOut', 'doctorPF', 'readersFee', 'rmtFee', 'pathoFee', 'aliases'].forEach(function (k) { it[k] = $('#pe_' + k, m).value; });
      ['srDoctorPF', 'srReadersFee', 'srRmtFee'].forEach(function (k) { var v = $('#pe_' + k, m).value.trim(); it[k] = v === '' ? null : v; });
      call('savePrice', { item: it, pin: PL.pin }).then(function (list) { B.prices = list; m.remove(); priceList(); toast('Price list saved'); }).catch(fail);
    };
  }

  /* ================================================================ OTHER INCOME */
  var OI = null;
  function viewOth() {
    var el = $('#v-oth'), t = B.today;
    OI = OI || { from: t.slice(0, 7) + '-01', to: lastDay(t.slice(0, 7)), f: { date: t, category: '', description: '', amount: '', receivedFrom: '', remarks: '' } };
    var f = OI.f;
    el.innerHTML = '<div class="cz"><div class="cz-entry">' +
      '<div><div class="card"><h2>' + (f.id ? 'Edit misc income' : 'Add misc income') + '</h2>' +
        '<p class="hint" style="margin:0">Money received that is not from a patient entry: rentals, certificates, supplies sold, etc. It is added to HappyHearts total income but not to the patient count.</p>' +
        '<div class="grid2"><div><label>Date</label><input type="date" id="oDate" value="' + esc(f.date) + '"></div>' +
        '<div><label>Amount (₱)</label><input id="oAmt" inputmode="decimal" value="' + esc(f.amount) + '"></div></div>' +
        '<label>Category</label><input id="oCat" list="czdl-ocat" value="' + esc(f.category) + '" placeholder="Pick or type a new one"><datalist id="czdl-ocat"></datalist>' +
        '<div class="chips" id="oChips"></div>' +
        '<label>Description</label><input id="oDesc" value="' + esc(f.description) + '" placeholder="e.g. December stall rental">' +
        '<label>Received from</label><input id="oFrom" value="' + esc(f.receivedFrom) + '" placeholder="optional">' +
        '<label>Remarks</label><input id="oRem" value="' + esc(f.remarks) + '" placeholder="optional, e.g. OR no.">' +
        '<div class="grid2" style="margin-top:16px"><button type="button" class="btn ghost" id="oClear">' + (f.id ? 'Cancel edit' : 'Clear') + '</button><button type="button" class="btn" id="oSave">Save</button></div>' +
      '</div></div>' +
      '<div><div class="card"><h2>Misc income list</h2><div class="grid2"><div><label>From</label><input type="date" id="oF" value="' + OI.from + '"></div><div><label>To</label><input type="date" id="oT" value="' + OI.to + '"></div></div><div id="oList" style="margin-top:12px"></div></div></div>' +
    '</div></div>';
    var keys = { oDate: 'date', oAmt: 'amount', oCat: 'category', oDesc: 'description', oFrom: 'receivedFrom', oRem: 'remarks' };
    Object.keys(keys).forEach(function (k) { $('#' + k).addEventListener('input', function () { f[keys[k]] = this.value; }); });
    $('#oClear').onclick = function () { OI.f = { date: t, category: '', description: '', amount: '', receivedFrom: '', remarks: '' }; viewOth(); };
    $('#oSave').onclick = function () {
      var b = $('#oSave');
      if (!String(f.category).trim()) return toast('Pick a category', true);
      if (!(num(f.amount) > 0)) return toast('Type the amount', true);
      b.disabled = true; b.textContent = 'Saving…';
      (f.id ? askPin('Save changes', 'Editing saved misc income needs your PIN.') : Promise.resolve({ pin: '' })).then(function (ap) {
      if (!ap) { b.disabled = false; b.textContent = 'Save'; return; }
      call('saveOther', { item: f, pin: ap.pin }).then(function (r) {
        toast('Saved misc income ' + peso(r.amount));
        OI.f = { date: f.date, category: '', description: '', amount: '', receivedFrom: '', remarks: '' }; viewOth();
      }).catch(function (e) { b.disabled = false; b.textContent = 'Save'; fail(e); });
      });
    };
    var load = function () {
      OI.from = $('#oF').value; OI.to = $('#oT').value; spin($('#oList'));
      call('listOther', { from: OI.from, to: OI.to }).then(function (r) {
        $('#czdl-ocat').innerHTML = r.categories.map(function (c) { return '<option value="' + esc(c) + '">'; }).join('');
        $('#oChips').innerHTML = r.categories.map(function (c) { return '<button type="button" class="chip' + (c === f.category ? ' on' : '') + '" data-c="' + esc(c) + '">' + esc(c) + '</button>'; }).join('');
        $$('#oChips .chip').forEach(function (b) { b.onclick = function () { f.category = b.getAttribute('data-c'); $('#oCat').value = f.category; $$('#oChips .chip').forEach(function (x) { x.classList.toggle('on', x === b); }); }; });
        var live = r.list.filter(function (o) { return o.status !== 'Void'; });
        var total = live.reduce(function (a, o) { return a + o.amount; }, 0), byCat = {};
        live.forEach(function (o) { byCat[o.category] = (byCat[o.category] || 0) + o.amount; });
        $('#oList').innerHTML = row('Total', peso(total), 'tot') + Object.keys(byCat).sort(function (a, b) { return byCat[b] - byCat[a]; }).map(function (k) { return row(esc(k), peso(byCat[k])); }).join('') +
          (r.list.length ? '<div class="scroll" style="margin-top:12px"><table class="t"><thead><tr><th>Date</th><th>Details</th><th class="n">Amount</th>' + (B.perms.money ? '<th></th>' : '') + '</tr></thead><tbody>' +
            r.list.map(function (o, i) { return '<tr class="' + (o.status === 'Void' ? 'void' : '') + '"><td style="white-space:nowrap">' + esc(sd(o.date)) + '</td><td><b>' + esc(o.category) + '</b>' +
              (o.description ? ' · ' + esc(o.description) : '') + '<div class="hint" style="margin:2px 0 0;font-size:12px">' + esc([o.receivedFrom, o.remarks, 'by ' + o.encodedBy].filter(Boolean).join(' · ')) + '</div></td>' +
              '<td class="n">' + peso(o.amount) + '</td>' + (B.perms.money ? '<td class="n">' + (o.status === 'Void' || o.closed ? (o.closed ? '<span class="hint">closed year</span>' : '') : (B.perms.edit ? '<button class="chip" data-e="' + i + '">Edit</button> ' : '') + '<button class="chip" data-v="' + i + '">Void</button>') + '</td>' : '') + '</tr>'; }).join('') +
            '</tbody></table></div>' : '<p class="hint">No misc income in this period.</p>');
        $$('#oList [data-e]').forEach(function (b) { b.onclick = function () { var o = r.list[+b.getAttribute('data-e')]; OI.f = Object.assign({}, o); viewOth(); window.scrollTo(0, 0); }; });
        $$('#oList [data-v]').forEach(function (b) { b.onclick = function () {
          var o = r.list[+b.getAttribute('data-v')];
          askPin('Void ' + o.category + ' ' + peso(o.amount), 'It stays in the list as void and is no longer counted.', true).then(function (ap) {
            if (ap) call('voidOther', { id: o.id, reason: ap.reason, pin: ap.pin }).then(function () { toast('Voided'); load(); }).catch(fail); }); }; });
      }).catch(fail);
    };
    $('#oF').onchange = load; $('#oT').onchange = load; load();
  }

  /* ================================================================ EXPENSES */
  var EX = null;
  function viewExp() {
    var el = $('#v-exp'), t = B.today;
    EX = EX || { from: t.slice(0, 7) + '-01', to: lastDay(t.slice(0, 7)), f: { date: t, category: '', description: '', amount: '', from: 'None', paidBy: '', remarks: '' } };
    var f = EX.f;
    el.innerHTML = '<div class="cz"><div class="cz-entry">' +
      '<div><div class="card"><h2>' + (f.id ? 'Edit expense' : 'Add expense') + '</h2>' +
        '<div class="grid2"><div><label>Date</label><input type="date" id="xDate" value="' + esc(f.date) + '"></div>' +
        '<div><label>Amount (₱)</label><input id="xAmt" inputmode="decimal" value="' + esc(f.amount) + '"></div></div>' +
        '<label>Category</label><input id="xCat" list="czdl-xcat" value="' + esc(f.category) + '" placeholder="Pick or type a new one"><datalist id="czdl-xcat"></datalist><div class="chips cols" id="xChips"></div>' +
        '<label>Description</label><input id="xDesc" value="' + esc(f.description) + '" placeholder="e.g. reagents for CBC, Meralco bill">' +
        '<label>Take this expense from</label><div id="xFrom" style="display:grid;gap:6px">' + [['HH', 'Deduct from HappyHearts income'], ['USXR', 'Deduct from Ultrasound / X-ray income (e.g. RDT fee)'], ['None', 'Out of pocket / c/o (not deducted)']].map(function (o) {
          return '<label style="display:flex;gap:10px;align-items:center;margin:0;color:var(--ink);font-size:15px;background:' + (f.from === o[0] ? '#fff4f4' : '#fff') + ';border:1px solid ' + (f.from === o[0] ? '#b3261e' : 'var(--line)') + ';border-radius:12px;padding:10px 12px;cursor:pointer">' +
            '<input type="radio" name="xFrom" value="' + o[0] + '" style="width:20px;min-height:20px"' + (f.from === o[0] ? ' checked' : '') + '><span>' + o[1] + '</span></label>'; }).join('') + '</div>' +
        '<div id="xPaidBox"' + (f.from !== 'None' ? ' hidden' : '') + '><label>Paid by / c/o</label><input id="xPaid" value="' + esc(f.paidBy) + '" placeholder="e.g. Dr. Cruz (out of pocket)"></div>' +
        '<label>Remarks</label><input id="xRem" value="' + esc(f.remarks) + '" placeholder="optional, e.g. OR / receipt no.">' +
        '<div class="grid2" style="margin-top:16px"><button type="button" class="btn ghost" id="xClear">' + (f.id ? 'Cancel edit' : 'Clear') + '</button><button type="button" class="btn" id="xSave" style="background:#b3261e">Save expense</button></div>' +
      '</div></div>' +
      '<div><div class="card"><h2>Expenses list</h2><div class="grid2"><div><label>From</label><input type="date" id="xF" value="' + EX.from + '"></div><div><label>To</label><input type="date" id="xT" value="' + EX.to + '"></div></div><div id="xList" style="margin-top:12px"></div></div></div>' +
    '</div></div>';
    var keys = { xDate: 'date', xAmt: 'amount', xCat: 'category', xDesc: 'description', xPaid: 'paidBy', xRem: 'remarks' };
    Object.keys(keys).forEach(function (k) { $('#' + k).addEventListener('input', function () { f[keys[k]] = this.value; }); });
    $$('#xFrom input').forEach(function (r) { r.onchange = function () { f.from = r.value; viewExp(); }; });
    $('#xClear').onclick = function () { EX.f = { date: t, category: '', description: '', amount: '', from: 'None', paidBy: '', remarks: '' }; viewExp(); };
    $('#xSave').onclick = function () {
      var b = $('#xSave');
      if (!String(f.category).trim()) return toast('Pick a category', true);
      if (!(num(f.amount) > 0)) return toast('Type the amount', true);
      b.disabled = true; b.textContent = 'Saving…';
      (f.id ? askPin('Save changes', 'Editing a saved expense needs your PIN.') : Promise.resolve({ pin: '' })).then(function (ap) {
      if (!ap) { b.disabled = false; b.textContent = 'Save expense'; return; }
      call('saveExp', { item: f, pin: ap.pin }).then(function (r) {
        toast('Saved expense ' + peso(r.amount) + (r.from === 'HH' ? ' · deducted from HH' : r.from === 'USXR' ? ' · deducted from ultrasound / X-ray' : ' · out of pocket / c/o'));
        EX.f = { date: f.date, category: '', description: '', amount: '', from: 'None', paidBy: '', remarks: '' }; viewExp();
      }).catch(function (e) { b.disabled = false; b.textContent = 'Save expense'; fail(e); });
      });
    };
    var load = function () {
      EX.from = $('#xF').value; EX.to = $('#xT').value; spin($('#xList'));
      call('listExp', { from: EX.from, to: EX.to }).then(function (r) {
        var S = r.summary, card = function (label, x, sub) {
          return '<div class="card" style="margin:0;border-color:#f3c7cc"><div class="hint" style="margin:0">' + label + ' · ' + esc(sub) + '</div><div style="font-size:26px;font-weight:700;color:#b3261e">' + peso(x.total) + '</div>' +
            row('Deducted from HH', peso(x.deducted)) + row('Out of pocket / c/o', peso(x.oop)) + '</div>'; };
        /* today / week / month expense totals are shown in the Census */
          card('This month', S.month, nd(r.today).slice(0, 2) + '/' + r.today.slice(0, 4)) + '</div>';
        $('#czdl-xcat').innerHTML = r.categories.map(function (c) { return '<option value="' + esc(c) + '">'; }).join('');
        $('#xChips').innerHTML = r.categories.map(function (c) { return '<button type="button" class="chip' + (c === f.category ? ' on' : '') + '" data-c="' + esc(c) + '">' + esc(c) + '</button>'; }).join('');
        $$('#xChips .chip').forEach(function (b) { b.onclick = function () {
          f.category = b.getAttribute('data-c'); $('#xCat').value = f.category; $$('#xChips .chip').forEach(function (x) { x.classList.toggle('on', x === b); });
          if (/^rdt fee/i.test(f.category) && f.from !== 'USXR') { f.from = 'USXR'; viewExp(); toast('RDT fee: deducted from ultrasound / X-ray income'); } }; });
        var live = r.list.filter(function (o) { return o.status !== 'Void'; });
        var sumF = function (fr) { return live.filter(function (o) { return o.from === fr; }).reduce(function (a, o) { return a + o.amount; }, 0); };
        var tot = live.reduce(function (a, o) { return a + o.amount; }, 0), ded = sumF('HH'), usx = sumF('USXR');
        $('#xList').innerHTML = (r.list.length ? '<div class="scroll"><table class="t"><thead><tr><th>Date</th><th>Details</th><th class="n">Amount</th>' + (B.perms.money ? '<th></th>' : '') + '</tr></thead><tbody>' +
            r.list.map(function (o, i) { return '<tr class="' + (o.status === 'Void' ? 'void' : '') + '"><td style="white-space:nowrap">' + esc(nd(o.date)) + '</td><td><b>' + esc(o.category) + '</b>' + (o.description ? ' · ' + esc(o.description) : '') +
              ' ' + (o.from === 'HH' ? '<span class="tg t-no">from HH</span>' : o.from === 'USXR' ? '<span class="tg t-Procedure">from US / X-ray</span>' : '<span class="tg t-Other">out of pocket' + (o.paidBy ? ': ' + esc(o.paidBy) : '') + '</span>') +
              '<div class="hint" style="margin:2px 0 0;font-size:12px">' + esc([o.remarks, 'by ' + o.encodedBy].filter(Boolean).join(' · ')) + '</div></td><td class="n">' + peso(o.amount) + '</td>' +
              (B.perms.money ? '<td class="n">' + (o.status === 'Void' || o.closed ? (o.closed ? '<span class="hint">closed year</span>' : '') : (B.perms.edit ? '<button class="chip" data-e="' + i + '">Edit</button> ' : '') + '<button class="chip" data-v="' + i + '">Void</button>') + '</td>' : '') + '</tr>'; }).join('') +
            '</tbody></table></div>' : '<p class="hint">No expenses in this period.</p>') +
          '<div style="margin-top:10px">' + row('Deducted from HH', peso(ded)) + row('Deducted from ultrasound / X-ray', peso(usx)) + row('Out of pocket / c/o', peso(tot - ded - usx)) + row('Total expenses', peso(tot), 'tot') + '</div>';
        $$('#xList [data-e]').forEach(function (b) { b.onclick = function () { EX.f = Object.assign({}, r.list[+b.getAttribute('data-e')]); viewExp(); window.scrollTo(0, 0); }; });
        $$('#xList [data-v]').forEach(function (b) { b.onclick = function () {
          var o = r.list[+b.getAttribute('data-v')];
          askPin('Void expense: ' + o.category + ' ' + peso(o.amount), 'It stays in the list as void and is no longer counted.', true).then(function (ap) {
            if (ap) call('voidExp', { id: o.id, reason: ap.reason, pin: ap.pin }).then(function () { toast('Voided'); load(); }).catch(fail); }); }; });
      }).catch(fail);
    };
    $('#xF').onchange = load; $('#xT').onchange = load; load();
  }

  /* ================================================================ DASHBOARD CARD (admin) */
  /* Summary → Total income: tap Today / This week / This month. Net income of HappyHearts is highlighted. */
  var DASHP = 'day', DASHD = null;
  function dash() {
    var el = document.getElementById('czDash'); if (!el) return;
    call('dash').then(function (d) { DASHD = d; drawDash(); }).catch(function () { el.innerHTML = ''; });
  }
  function drawDash() {
    var el = document.getElementById('czDash'), d = DASHD; if (!el || !d) return;
    var X = d[DASHP] || {}, pts = { day: d.dayPatients, week: d.weekPatients, month: d.monthPatients }[DASHP];
    var sub = { day: nd(d.today), week: nd(d.weekFrom) + ' – ' + nd(d.today), month: nd(d.monthFrom) + ' – ' + nd(d.monthTo) }[DASHP];
    el.innerHTML = '<div class="cz"><div class="card">' +
      '<div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center"><h2 style="margin:0">Total income</h2>' +
      '<div class="seg2">' + [['day', 'Today'], ['week', 'This week'], ['month', 'This month']].map(function (p) {
        return '<button type="button" class="chip' + (DASHP === p[0] ? ' on' : '') + '" data-dp="' + p[0] + '">' + p[1] + '</button>'; }).join('') + '</div></div>' +
      '<p class="hint" style="margin:6px 0 12px">' + esc(sub) + ' · ' + pts + ' patient' + (pts === 1 ? '' : 's') + '</p>' +
      '<div style="background:#e7f6ec;border:2px solid #1f7a3f;border-radius:14px;padding:14px 16px;margin-bottom:12px">' +
        '<div style="color:#0f4f26;font-weight:700">Net income of HappyHearts</div>' +
        '<div style="font-size:clamp(32px,6vw,44px);font-weight:800;color:#1f7a3f;line-height:1.1;font-variant-numeric:tabular-nums">' + peso(X.NetIncome) + '</div></div>' +
      row('HappyHearts income (patients)', peso(X.HHIncome)) + row('Misc income', peso(X.OtherIncome)) + row('Total income', peso(X.TotalIncome), 'tot') +
      row('Less expenses deducted', peso(-X.ExpDeducted)) + row('Net income', peso(X.NetIncome), 'tot') +
      row('Out-of-pocket expenses (not deducted)', peso(X.ExpOutOfPocket)) +
      '<div style="margin-top:12px;padding-top:6px;border-top:2px dashed var(--line)"><div class="hint" style="margin:0 0 4px">Separate, not included in the totals above</div>' +
      row('Ultrasound collections', peso(X.Ultrasound)) + row('X-ray collections', peso(X.Xray)) + row('Ultrasound + X-ray total', peso((X.Ultrasound || 0) + (X.Xray || 0))) +
      row('Less RDT fees / ultrasound &amp; X-ray expenses', peso(-(X.ExpUSXR || 0))) + row('Ultrasound + X-ray net', peso(X.USXRNet), 'tot') + '</div>' +
      '<div style="display:flex;justify-content:space-between;gap:10px;margin-top:10px;align-items:center"><span class="hint" style="margin:0">Counted from ' + esc(nd(d.start)) + '.</span>' +
      '<button class="btn ghost noprint" id="czOpen" style="min-height:36px;padding:6px 14px">Open census</button></div></div></div>';
    $$('[data-dp]', el).forEach(function (b) { b.onclick = function () { DASHP = b.getAttribute('data-dp'); drawDash(); }; });
    document.getElementById('czOpen').onclick = function () { window.HHC.show('cen'); };
  }

  /* ================================================================ public */
  window.CZ = {
    show: function (v) {
      var el = $(v === 'setpl' ? '#setPl' : '#v-' + v); if (!el) return; spin(el);
      boot().then(function () { ({ entry: viewEntry, rec: viewRec, cen: viewCen, oth: viewOth, pl: function () { viewPl('#v-pl'); }, exp: viewExp, setpl: function () { viewPl('#setPl'); } })[v](); }).catch(function (e) { el.innerHTML = '<div class="card"><p class="msg err">' + esc(e.message) + '</p></div>'; });
    },
    dash: dash,
    reset: function () { B = null; E = null; REC = null; REP = null; OI = null; EX = null; }
  };
})();
