/**
 * HappyHearts Census — add-on for the HappyHearts Attendance Apps Script.
 * Put this in its own script file (Census.gs) next to Code.gs. Uses the same Staff PINs.
 * Tabs it uses in the same Google Sheet: "Visits", "Visit Items", "Price List".
 *
 * Money rules for every test / service line:
 *   HappyHearts income = amount charged − send-out − reader's fee − RMT fee − patho fee − referral fee − doctor's PF
 *   Items marked "In HH income = No" in the Price List (Ultrasound and X-ray for now) give HappyHearts ₱0;
 *   their collections are shown as a separate total.
 */

/* Called from doPost in Code.gs: census(pin, action, args). */
function census(pin, action, args) { return CZ.api(pin, action, args || {}); }

/* Run once from the editor after pasting this file. */
function censusSetup() { return CZ.setup(); }

/* Used by the patient counter in Code.gs: { 'yyyy-MM-dd': number of patients with an entry that day }. */
function censusPatientCounts() { return CZ.patientCounts(); }

var CZ = (function () {
  var T_VISITS = 'Visits', T_ITEMS = 'Visit Items', T_PRICES = 'Price List', T_OTHER = 'Other Income';
  var OTHER_CATS = 'Medical certificate, Rental, Medicines / supplies sold, Package / company payment, Others';
  var HEAD = {};
  HEAD[T_VISITS] = ['VisitID', 'Date', 'LabNo', 'Patient', 'Age', 'Sex', 'DiscountType', 'Gross', 'Discount', 'Collected',
    'SendOut', 'DoctorPF', 'ReadersFee', 'RMTFee', 'PathoFee', 'ReferralFee', 'NotInHH',
    'LabNet', 'ProcedureNet', 'HistoNet', 'ConsultNet', 'OtherNet', 'HHIncome',
    'Remarks', 'Source', 'EncodedBy', 'EncodedAt', 'Status', 'NeedsReview'];
  HEAD[T_ITEMS] = ['VisitID', 'Date', 'Type', 'Group', 'Item', 'RecordedAs', 'Price', 'Charged', 'Discount',
    'SendOut', 'ReadersFee', 'Reader', 'RMTFee', 'RMT', 'PathoFee', 'Pathologist', 'ReferralFee', 'ReferredBy',
    'DoctorPF', 'Doctor', 'InHH', 'HHNet', 'Status'];
  HEAD[T_OTHER] = ['ID', 'Date', 'Category', 'Description', 'Amount', 'ReceivedFrom', 'Remarks', 'EncodedBy', 'EncodedAt', 'Status'];
  HEAD[T_PRICES] = ['ID', 'Type', 'Group', 'Category', 'Name', 'Regular', 'SeniorPWD', 'SendOutCost', 'ReadersFee',
    'RMTFee', 'DoctorPF', 'PathoFee', 'InHHIncome', 'Aliases', 'Notes', 'Active'];

  var TYPES = ['Lab', 'Procedure', 'Histopath', 'Consult', 'Other'];
  var DISCOUNTS = ['Regular', 'Senior', 'PWD', 'Complimentary', 'Other'];
  var FEES = ['SendOut', 'ReadersFee', 'RMTFee', 'PathoFee', 'ReferralFee', 'DoctorPF'];
  var SUMS = ['Gross', 'Discount', 'Collected', 'SendOut', 'DoctorPF', 'ReadersFee', 'RMTFee', 'PathoFee', 'ReferralFee',
    'NotInHH', 'LabNet', 'ProcedureNet', 'HistoNet', 'ConsultNet', 'OtherNet', 'HHIncome'];
  var FEE_KEY = { SendOut: 'sendOut', ReadersFee: 'readersFee', RMTFee: 'rmtFee', PathoFee: 'pathoFee', ReferralFee: 'referralFee', DoctorPF: 'doctorPF' };
  var NET_COL = { Lab: 'LabNet', Procedure: 'ProcedureNet', Histopath: 'HistoNet', Consult: 'ConsultNet', Other: 'OtherNet' };

  /* Who can do what. user comes from auth() in Code.gs: { name, title, role: admin | secretary | employee }. */
  function perms(u) {
    if (u.role === 'admin') return { types: TYPES, money: true, edit: true, prices: true };
    if (u.role === 'secretary') return { types: TYPES, money: true, edit: false, prices: false };
    if (String(u.title).toLowerCase() === 'radtech') return { types: ['Procedure'], money: false, edit: false, prices: false };
    return { types: ['Lab', 'Other'], money: false, edit: false, prices: false };
  }

  /* ---------------- helpers ---------------- */
  function ss() { return SpreadsheetApp.getActive(); }
  function tab(name) {
    var s = ss().getSheetByName(name);
    if (!s) {
      s = ss().insertSheet(name);
      s.getRange(1, 1, 1, HEAD[name].length).setValues([HEAD[name]]).setFontWeight('bold').setBackground('#e5eefb');
      s.setFrozenRows(1);
    }
    return s;
  }
  function head(name) { var s = tab(name); return s.getRange(1, 1, 1, s.getLastColumn()).getValues()[0]; }
  function read(name) {
    var v = tab(name).getDataRange().getValues(); if (v.length < 2) return [];
    var h = v[0], out = [];
    for (var r = 1; r < v.length; r++) {
      var o = { _row: r + 1 }, any = false;
      for (var c = 0; c < h.length; c++) { if (!h[c]) continue; o[h[c]] = v[r][c]; if (v[r][c] !== '' && v[r][c] !== null) any = true; }
      if (any) out.push(o);
    }
    return out;
  }
  function toRow(h, o) { return h.map(function (k) { return o[k] === undefined || o[k] === null ? '' : o[k]; }); }
  function append(name, objs) {
    if (!objs.length) return;
    var s = tab(name), h = head(name);
    s.getRange(s.getLastRow() + 1, 1, objs.length, h.length).setValues(objs.map(function (o) { return toRow(h, o); }));
  }
  function writeRow(name, o) { var h = head(name); tab(name).getRange(o._row, 1, 1, h.length).setValues([toRow(h, o)]); }
  function ymd(v) {
    if (Object.prototype.toString.call(v) === '[object Date]') return Utilities.formatDate(v, TZ, 'yyyy-MM-dd');
    var s = String(v == null ? '' : v).trim();
    return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : '';
  }
  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }
  function r2(n) { return Math.round(n * 100) / 100; }
  function str(v) { return v === null || v === undefined ? '' : String(v).trim(); }
  function yes(v) { return !(v === false || /^(no|false|0)$/i.test(str(v))); }
  function key(name) { return str(name).toLowerCase().replace(/[^a-z]/g, ''); }
  function lock(fn) { var l = LockService.getScriptLock(); l.waitLock(30000); try { return fn(); } finally { l.releaseLock(); } }
  function need(ok, msg) { if (!ok) throw new Error(msg || 'Your role is not allowed to do this.'); }

  /* ---------------- setup ---------------- */
  function setup() {
    [T_VISITS, T_ITEMS, T_PRICES, T_OTHER].forEach(tab);
    if (!str(setting('Other income categories'))) setSetting('Other income categories', OTHER_CATS);
    if (!str(setting('Census start date'))) setSetting('Census start date', today());
    return 'Census tabs ready. Patient count from entries starts ' + setting('Census start date');
  }
  function startDate() { var s = setting('Census start date'); return ymd(s) || str(s) || today(); }

  /* ---------------- price list ---------------- */
  function prices() {
    return read(T_PRICES).map(function (p) {
      var reg = num(p.Regular);
      return {
        id: str(p.ID), type: TYPES.indexOf(p.Type) >= 0 ? p.Type : 'Lab', group: str(p.Group), category: str(p.Category),
        name: str(p.Name), regular: reg, senior: str(p.SeniorPWD) === '' ? r2(reg * 0.8) : num(p.SeniorPWD),
        sendOut: num(p.SendOutCost), readersFee: num(p.ReadersFee), rmtFee: num(p.RMTFee), doctorPF: num(p.DoctorPF),
        pathoFee: num(p.PathoFee), inHH: yes(p.InHHIncome), aliases: str(p.Aliases), notes: str(p.Notes), active: yes(p.Active)
      };
    }).filter(function (p) { return p.name; });
  }
  function savePrice(it) {
    need(str(it.name), 'Name is required.'); need(TYPES.indexOf(it.type) >= 0, 'Pick a type.');
    return lock(function () {
      var list = read(T_PRICES);
      var o = it.id ? list.filter(function (p) { return str(p.ID) === str(it.id); })[0] : null;
      var isNew = !o;
      if (isNew) o = { ID: 'P' + (list.length + 1) + '-' + Utilities.getUuid().slice(0, 4) };
      o.Type = it.type; o.Group = str(it.group); o.Category = str(it.category); o.Name = str(it.name);
      o.Regular = num(it.regular); o.SeniorPWD = str(it.senior) === '' ? r2(num(it.regular) * 0.8) : num(it.senior);
      o.SendOutCost = num(it.sendOut); o.ReadersFee = num(it.readersFee); o.RMTFee = num(it.rmtFee);
      o.DoctorPF = num(it.doctorPF); o.PathoFee = num(it.pathoFee); o.InHHIncome = it.inHH === false ? 'No' : 'Yes';
      o.Aliases = str(it.aliases); o.Notes = str(it.notes); o.Active = it.active === false ? 'No' : 'Yes';
      if (isNew) append(T_PRICES, [o]); else writeRow(T_PRICES, o);
      return prices();
    });
  }

  /* ---------------- bootstrap ---------------- */
  function bootstrap(u) {
    var items = read(T_ITEMS), counts = {}, names = { readers: {}, rmts: {}, pathologists: {}, referrers: {}, doctors: {} };
    items.forEach(function (i) {
      if (i.Status !== 'Void' && i.Type === 'Lab') counts[i.Item] = (counts[i.Item] || 0) + 1;
      [['Reader', 'readers'], ['RMT', 'rmts'], ['Pathologist', 'pathologists'], ['ReferredBy', 'referrers'], ['Doctor', 'doctors']]
        .forEach(function (p) { if (str(i[p[0]])) names[p[1]][str(i[p[0]])] = 1; });
    });
    Object.keys(names).forEach(function (k) { names[k] = Object.keys(names[k]).sort(); });
    return {
      user: u, perms: perms(u), prices: prices(), today: today(), names: names, discounts: DISCOUNTS, types: TYPES,
      popular: Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; }).slice(0, 16)
    };
  }

  /* ---------------- visits ---------------- */
  function computeLine(l) {
    var o = { Type: l.type, Group: str(l.group), Item: str(l.item), RecordedAs: str(l.recordedAs),
      Price: num(l.price), Charged: num(l.charged), InHH: l.inHH === false ? 'No' : 'Yes',
      Reader: str(l.reader), RMT: str(l.rmt), Pathologist: str(l.pathologist), ReferredBy: str(l.referredBy), Doctor: str(l.doctor) };
    o.Discount = r2(o.Price - o.Charged);
    var fees = 0;
    FEES.forEach(function (f) { o[f] = num(l[FEE_KEY[f]]); fees += o[f]; });
    o.HHNet = o.InHH === 'No' ? 0 : r2(o.Charged - fees);
    return o;
  }
  function nextLabNo(d) {
    var k = 'cz_labno_' + d.slice(2, 4) + d.slice(5, 7), p = PropertiesService.getScriptProperties();
    var n = num(p.getProperty(k)) + 1; p.setProperty(k, String(n));
    return d.slice(2, 4) + d.slice(5, 7) + '-' + ('000' + n).slice(-4);
  }
  function saveVisit(u, v) {
    var P = perms(u), date = ymd(v.date) || today();
    var patient = str(v.patient).replace(/\s+/g, ' ').replace(/\s*,\s*/g, ', ');
    need(patient, 'Type the patient name.');
    need(v.lines && v.lines.length, 'Add at least one test or service.');
    need(!v.id || P.edit, 'Only Admin can edit saved records.');
    if (DISCOUNTS.indexOf(v.discountType) < 0) v.discountType = 'Regular';
    v.lines.forEach(function (l) {
      need(P.types.indexOf(l.type) >= 0, 'Your role cannot encode ' + l.type + ' services.');
      need(str(l.item), 'A line has no name.');
      need(num(l.charged) >= 0, 'Amount cannot be negative: ' + l.item);
    });
    return lock(function () {
      var old = null;
      if (v.id) { old = read(T_VISITS).filter(function (x) { return x.VisitID === v.id; })[0]; need(old, 'Record not found.'); }
      var id = v.id || ('V' + Utilities.formatDate(new Date(), TZ, 'yyMMddHHmmss') + Math.floor(Math.random() * 90 + 10));
      var lines = v.lines.map(computeLine), t = {};
      SUMS.forEach(function (k) { t[k] = 0; });
      lines.forEach(function (l) {
        t.Gross += l.Price; t.Discount += l.Discount; t.Collected += l.Charged;
        FEES.forEach(function (f) { t[f] += l[f]; });
        if (l.InHH === 'No') t.NotInHH += l.Charged;
        t[NET_COL[l.Type] || 'OtherNet'] += l.HHNet; t.HHIncome += l.HHNet;
      });
      SUMS.forEach(function (k) { t[k] = r2(t[k]); });
      var row = { VisitID: id, Date: date, LabNo: str(v.labNo) || (old ? old.LabNo : nextLabNo(date)), Patient: patient,
        Age: str(v.age), Sex: str(v.sex).toUpperCase().slice(0, 1), DiscountType: v.discountType,
        Remarks: str(v.remarks) + (old ? ' [edited by ' + u.name + ' ' + today() + ']' : ''),
        Source: old ? old.Source : 'App', EncodedBy: old ? old.EncodedBy : u.name, EncodedAt: old ? old.EncodedAt : new Date(),
        Status: 'Active', NeedsReview: '' };
      SUMS.forEach(function (k) { row[k] = t[k]; });
      var items = lines.map(function (l) { l.VisitID = id; l.Date = date; l.Status = 'Active'; return l; });
      if (old) { row._row = old._row; writeRow(T_VISITS, row); deleteItems(id); } else append(T_VISITS, [row]);
      append(T_ITEMS, items);
      clearCounts();
      return { id: id, labNo: row.LabNo, hhIncome: t.HHIncome };
    });
  }
  function deleteItems(id) {
    var s = tab(T_ITEMS);
    read(T_ITEMS).filter(function (i) { return i.VisitID === id; }).map(function (i) { return i._row; })
      .sort(function (a, b) { return b - a; }).forEach(function (r) { s.deleteRow(r); });
  }
  function voidVisit(u, id, reason) {
    return lock(function () {
      var v = read(T_VISITS).filter(function (x) { return x.VisitID === id; })[0];
      need(v, 'Record not found.');
      v.Status = 'Void';
      v.Remarks = str(v.Remarks) + ' [voided by ' + u.name + ' ' + today() + (reason ? ': ' + str(reason) : '') + ']';
      writeRow(T_VISITS, v);
      var s = tab(T_ITEMS), col = head(T_ITEMS).indexOf('Status') + 1;
      read(T_ITEMS).forEach(function (i) { if (i.VisitID === id) s.getRange(i._row, col).setValue('Void'); });
      clearCounts();
      return true;
    });
  }
  function itemsByVisit() { var m = {}; read(T_ITEMS).forEach(function (i) { (m[i.VisitID] = m[i.VisitID] || []).push(i); }); return m; }
  function visitOut(v, items, money) {
    var o = { id: v.VisitID, date: ymd(v.Date), labNo: str(v.LabNo), patient: str(v.Patient), age: str(v.Age), sex: str(v.Sex),
      discountType: str(v.DiscountType) || 'Regular', remarks: str(v.Remarks), source: str(v.Source), encodedBy: str(v.EncodedBy),
      status: str(v.Status) || 'Active', needsReview: str(v.NeedsReview),
      items: (items || []).map(function (i) {
        var x = { type: str(i.Type) || 'Lab', group: str(i.Group), item: str(i.Item), recordedAs: str(i.RecordedAs), inHH: yes(i.InHH) };
        if (money) {
          x.price = num(i.Price); x.charged = num(i.Charged); x.hhNet = num(i.HHNet);
          x.sendOut = num(i.SendOut); x.readersFee = num(i.ReadersFee); x.rmtFee = num(i.RMTFee); x.pathoFee = num(i.PathoFee);
          x.referralFee = num(i.ReferralFee); x.doctorPF = num(i.DoctorPF);
        }
        x.reader = str(i.Reader); x.rmt = str(i.RMT); x.pathologist = str(i.Pathologist); x.referredBy = str(i.ReferredBy); x.doctor = str(i.Doctor);
        return x;
      }) };
    if (money) SUMS.forEach(function (k) { o[k] = num(v[k]); });
    return o;
  }
  function listVisits(u, a) {
    var money = perms(u).money, from = ymd(a.from) || today(), to = ymd(a.to) || from, q = str(a.q).toLowerCase(), m = itemsByVisit();
    return read(T_VISITS).filter(function (v) {
      if (q) return str(v.Patient).toLowerCase().indexOf(q) >= 0 || str(v.LabNo).toLowerCase().indexOf(q) >= 0;
      var d = ymd(v.Date); return d >= from && d <= to;
    }).map(function (v) { return visitOut(v, m[v.VisitID], money); })
      .sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : (a.id < b.id ? 1 : -1); }).slice(0, 300);
  }
  function getVisit(u, id) {
    var v = read(T_VISITS).filter(function (x) { return x.VisitID === id; })[0];
    need(v, 'Record not found.');
    return visitOut(v, itemsByVisit()[id], perms(u).money);
  }

  /* ---------------- patients ---------------- */
  function patientIndex() {
    var idx = {};
    read(T_VISITS).forEach(function (v) {
      if (v.Status === 'Void' || !str(v.Patient)) return;
      var k = key(v.Patient), d = ymd(v.Date);
      var p = idx[k] || (idx[k] = { name: str(v.Patient), visits: 0, days: {}, last: '', first: '', age: '', sex: '' });
      p.days[d] = 1;
      if (!p.first || d < p.first) p.first = d;
      if (d >= p.last) { p.last = d; p.name = str(v.Patient); p.age = str(v.Age); p.sex = str(v.Sex); }
    });
    return Object.keys(idx).map(function (k) { var p = idx[k]; p.visits = Object.keys(p.days).length; delete p.days; return p; });
  }
  function searchPatients(q) {
    q = key(q); if (q.length < 2) return [];
    return patientIndex().filter(function (p) { return key(p.name).indexOf(q) >= 0; })
      .sort(function (a, b) { return a.last < b.last ? 1 : -1; }).slice(0, 8);
  }
  function patientList(q) {
    q = key(q);
    return patientIndex().filter(function (p) { return !q || key(p.name).indexOf(q) >= 0; })
      .sort(function (a, b) { return a.last < b.last ? 1 : a.last > b.last ? -1 : 0; }).slice(0, 300);
  }
  /* Automatic patient count: one per patient per day (several entries the same day still count once). */
  function patientCounts() {
    var c = CacheService.getScriptCache(), hit = c.get('cz_counts');
    if (hit) return JSON.parse(hit);
    var start = startDate(), seen = {}, out = {};
    read(T_VISITS).forEach(function (v) {
      var d = ymd(v.Date); if (!d || d < start || v.Status === 'Void') return;
      var k = d + '|' + key(v.Patient); if (seen[k]) return; seen[k] = 1; out[d] = (out[d] || 0) + 1;
    });
    try { c.put('cz_counts', JSON.stringify(out), 120); } catch (e) {}
    return out;
  }
  function clearCounts() { try { CacheService.getScriptCache().remove('cz_counts'); } catch (e) {} }

  /* ---------------- census report ---------------- */
  /* ---------------- other income (not tied to a patient; counts in HappyHearts income, not in the patient count) ---------------- */
  function otherCats() { return str(setting('Other income categories') || OTHER_CATS).split(',').map(str).filter(Boolean); }
  function otherRows(from, to) {
    return read(T_OTHER).filter(function (o) { var d = ymd(o.Date); return o.Status !== 'Void' && d >= from && d <= to; });
  }
  function otherOut(o) {
    return { id: str(o.ID), date: ymd(o.Date), category: str(o.Category), description: str(o.Description), amount: num(o.Amount),
      receivedFrom: str(o.ReceivedFrom), remarks: str(o.Remarks), encodedBy: str(o.EncodedBy), status: str(o.Status) || 'Active' };
  }
  function listOther(a) {
    var from = ymd(a.from) || today(), to = ymd(a.to) || from;
    var list = read(T_OTHER).filter(function (o) { var d = ymd(o.Date); return d >= from && d <= to; }).map(otherOut)
      .sort(function (x, y) { return x.date < y.date ? 1 : x.date > y.date ? -1 : (x.id < y.id ? 1 : -1); });
    return { list: list, categories: otherCats() };
  }
  function saveOther(u, o) {
    var amt = num(o.amount);
    need(str(o.category), 'Pick a category.');
    need(amt > 0, 'Type the amount.');
    need(!o.id || u.role === 'admin', 'Only Admin can edit saved other income.');
    return lock(function () {
      var row;
      if (o.id) { row = read(T_OTHER).filter(function (x) { return str(x.ID) === str(o.id); })[0]; need(row, 'Record not found.'); }
      else row = { ID: 'O' + Utilities.formatDate(new Date(), TZ, 'yyMMddHHmmss') + Math.floor(Math.random() * 90 + 10), EncodedBy: u.name, EncodedAt: new Date(), Status: 'Active' };
      row.Date = ymd(o.date) || today(); row.Category = str(o.category); row.Description = str(o.description);
      row.Amount = r2(amt); row.ReceivedFrom = str(o.receivedFrom);
      row.Remarks = str(o.remarks) + (o.id ? ' [edited by ' + u.name + ' ' + today() + ']' : '');
      if (o.id) writeRow(T_OTHER, row); else append(T_OTHER, [row]);
      var cats = otherCats();
      if (cats.map(function (c) { return c.toLowerCase(); }).indexOf(row.Category.toLowerCase()) < 0) setSetting('Other income categories', cats.concat(row.Category).join(', '));
      return otherOut(row);
    });
  }
  function voidOther(u, id, reason) {
    return lock(function () {
      var row = read(T_OTHER).filter(function (x) { return str(x.ID) === str(id); })[0];
      need(row, 'Record not found.');
      row.Status = 'Void';
      row.Remarks = str(row.Remarks) + ' [voided by ' + u.name + ' ' + today() + (reason ? ': ' + str(reason) : '') + ']';
      writeRow(T_OTHER, row);
      return true;
    });
  }

  function report(u, from, to) {
    var money = perms(u).money;
    from = ymd(from) || today(); to = ymd(to) || from;
    var visits = read(T_VISITS).filter(function (v) { var d = ymd(v.Date); return v.Status !== 'Void' && d >= from && d <= to; });
    var ids = {}; visits.forEach(function (v) { ids[v.VisitID] = 1; });
    var items = read(T_ITEMS).filter(function (i) { return ids[i.VisitID] && i.Status !== 'Void'; });
    var tot = {}, pts = {}, daily = {};
    SUMS.forEach(function (k) { tot[k] = 0; });
    visits.forEach(function (v) {
      var d = ymd(v.Date), k = key(v.Patient);
      var day = daily[d] || (daily[d] = { date: d, pts: {}, visits: 0, Lab: 0, Procedure: 0, Histopath: 0, Consult: 0, Other: 0 });
      pts[d + '|' + k] = 1; day.pts[k] = 1; day.visits++;
      SUMS.forEach(function (s) { tot[s] += num(v[s]); day[s] = (day[s] || 0) + num(v[s]); });
    });
    var counts = { Lab: 0, Procedure: 0, Histopath: 0, Consult: 0, Other: 0 }, byItem = {}, groups = {},
      people = { doctors: {}, readers: {}, rmts: {}, pathologists: {}, referrers: {} };
    function add(map, k, n) { if (n) map[k] = r2((map[k] || 0) + n); }
    items.forEach(function (i) {
      var type = TYPES.indexOf(i.Type) >= 0 ? i.Type : 'Lab', d = ymd(i.Date);
      counts[type]++; if (daily[d]) daily[d][type]++;
      var b = byItem[type + '|' + i.Item] || (byItem[type + '|' + i.Item] = { type: type, item: str(i.Item), count: 0, charged: 0, hhNet: 0, inHH: yes(i.InHH) });
      b.count++; b.charged += num(i.Charged); b.hhNet += num(i.HHNet);
      if (type === 'Procedure' || type === 'Consult' || type === 'Histopath') {
        var gname = str(i.Group) || type;
        var g = groups[type + '|' + gname] || (groups[type + '|' + gname] = { type: type, name: gname, count: 0, charged: 0, fees: 0, hhNet: 0, inHH: yes(i.InHH) });
        g.count++; g.charged += num(i.Charged); g.hhNet += num(i.HHNet);
        g.fees += num(i.ReadersFee) + num(i.RMTFee) + num(i.DoctorPF) + num(i.PathoFee) + num(i.ReferralFee);
      }
      add(people.doctors, str(i.Doctor) || 'Not specified', num(i.DoctorPF));
      add(people.readers, str(i.Reader) || 'Not specified', num(i.ReadersFee));
      add(people.rmts, str(i.RMT) || 'Not specified', num(i.RMTFee));
      add(people.pathologists, str(i.Pathologist) || 'Not specified', num(i.PathoFee));
      add(people.referrers, str(i.ReferredBy) || 'Not specified', num(i.ReferralFee));
    });
    var vals = function (o) { return Object.keys(o).map(function (k) { return o[k]; }); };
    var list = function (o) { return Object.keys(o).map(function (k) { return { name: k, amount: o[k] }; }).sort(function (a, b) { return b.amount - a.amount; }); };
    var out = { from: from, to: to, money: money, patients: Object.keys(pts).length, visits: visits.length, counts: counts,
      items: vals(byItem).sort(function (a, b) { return b.count - a.count || (a.item < b.item ? -1 : 1); }),
      groups: vals(groups).sort(function (a, b) { return a.type < b.type ? -1 : a.type > b.type ? 1 : b.count - a.count; }),
      daily: vals(daily).map(function (d) { d.patients = Object.keys(d.pts).length; delete d.pts; return d; }).sort(function (a, b) { return a.date < b.date ? -1 : 1; }) };
    if (money) {
      var cats = {};
      otherRows(from, to).forEach(function (o) {
        var d = ymd(o.Date), amt = num(o.Amount);
        tot.OtherIncome = (tot.OtherIncome || 0) + amt; add(cats, str(o.Category) || 'Others', amt);
        var day = out.daily.filter(function (x) { return x.date === d; })[0];
        if (!day) { day = { date: d, patients: 0, visits: 0, Lab: 0, Procedure: 0, Histopath: 0, Consult: 0, Other: 0 }; SUMS.forEach(function (k) { day[k] = 0; }); out.daily.push(day); }
        day.OtherIncome = r2((day.OtherIncome || 0) + amt);
      });
      out.daily.sort(function (a, b) { return a.date < b.date ? -1 : 1; });
      out.daily.forEach(function (d) { d.OtherIncome = d.OtherIncome || 0; d.TotalIncome = r2(d.HHIncome + d.OtherIncome); });
      SUMS.forEach(function (k) { tot[k] = r2(tot[k]); });
      tot.OtherIncome = r2(tot.OtherIncome || 0);
      tot.TotalIncome = r2(tot.HHIncome + tot.OtherIncome);
      out.totals = tot;
      out.otherByCategory = list(cats);
      Object.keys(people).forEach(function (k) { out[k] = list(people[k]); });
    } else {
      out.items.forEach(function (i) { delete i.charged; delete i.hhNet; });
      out.groups.forEach(function (g) { delete g.charged; delete g.fees; delete g.hhNet; });
      out.daily.forEach(function (d) { SUMS.forEach(function (k) { delete d[k]; }); });
    }
    return out;
  }
  function lastDay(ym) { var p = ym.split('-'); return ym + '-' + new Date(Date.UTC(Number(p[0]), Number(p[1]), 0)).getUTCDate(); }
  function dash(u) {
    var t = today(), ym = t.slice(0, 7), c1 = Number(t.slice(8)) <= 15;
    var cf = c1 ? ym + '-01' : ym + '-16', ct = c1 ? ym + '-15' : lastDay(ym);
    var d = report(u, t, t), c = report(u, cf, ct), m = report(u, ym + '-01', lastDay(ym));
    return { today: t, cutFrom: cf, cutTo: ct, day: d.totals, cut: c.totals, month: m.totals, dayCounts: d.counts, dayPatients: d.patients };
  }

  /* ---------------- entry point ---------------- */
  function api(pin, action, a) {
    var u = auth(pin), P = perms(u);
    switch (action) {
      case 'bootstrap': return bootstrap(u);
      case 'searchPatients': return searchPatients(a.q);
      case 'patients': return patientList(a.q);
      case 'saveVisit': return saveVisit(u, a.visit || {});
      case 'listVisits': return listVisits(u, a);
      case 'getVisit': return getVisit(u, a.id);
      case 'voidVisit': need(P.edit, 'Only Admin can void records.'); return voidVisit(u, a.id, a.reason);
      case 'report': return report(u, a.from, a.to);
      case 'dash': need(u.role === 'admin', 'Admins only.'); return dash(u);
      case 'listOther': need(P.money, 'Only Admin and Secretary can see other income.'); return listOther(a);
      case 'saveOther': need(P.money, 'Only Admin and Secretary can add other income.'); return saveOther(u, a.item || {});
      case 'voidOther': need(P.edit, 'Only Admin can void.'); return voidOther(u, a.id, a.reason);
      case 'savePrice': need(P.prices, 'Only Admin can change the price list.'); return savePrice(a.item || {});
    }
    throw new Error('Unknown census action.');
  }

  return { api: api, setup: setup, patientCounts: patientCounts, computeLine: computeLine };
})();
