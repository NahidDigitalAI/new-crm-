// ============================================================
// Study Abroad Lead CRM — Dual Google Sheets Backend (Apps Script)
// ============================================================
// Sheet 1 (Admin Sheet — Private): Stores "Users" & "Settings"
// Sheet 2 (Leads Sheet — Separate): Stores ONLY "Leads"
//
// Setup:
// 1. Open your ADMIN Google Sheet -> Extensions -> Apps Script
// 2. Paste this code into Code.gs
// 3. (Optional) Paste your separate LEADS Google Sheet URL in DEFAULT_LEADS_SHEET_URL below
//    (or set it anytime later from the CRM's Admin tab!)
// 4. Deploy -> Manage deployments -> Edit -> New version -> Deploy
//    (Execute as: Me | Who has access: Anyone)
// ============================================================

const DEFAULT_ADMIN_EMAIL = "nahiddigitalai@gmail.com";
const DEFAULT_ADMIN_PASS  = "415680";
const DEFAULT_ADMIN_NAME  = "Admin";

// Optional: Paste your separate Leads Google Sheet URL (or Sheet ID) here.
// You can also set/change it directly from the CRM's Admin tab without redeploying.
const DEFAULT_LEADS_SHEET_URL = "";

function extractSheetId_(input) {
  const s = String(input || "").trim();
  if (!s) return "";
  const m = s.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (m) return m[1];
  if (/^[a-zA-Z0-9-_]{20,}$/.test(s)) return s;
  return "";
}

function getLeadsSheetUrl_() {
  const props = PropertiesService.getScriptProperties();
  return (props.getProperty("CRM_LEADS_SHEET_URL") || DEFAULT_LEADS_SHEET_URL || "").trim();
}

function getAdminSS_() {
  return SpreadsheetApp.getActiveSpreadsheet();
}

function getLeadsSS_() {
  const url = getLeadsSheetUrl_();
  const id = extractSheetId_(url);
  if (id) {
    return SpreadsheetApp.openById(id);
  }
  return getAdminSS_();
}

function getSecret_() {
  const props = PropertiesService.getScriptProperties();
  let secret = props.getProperty("CRM_TOKEN_SECRET");
  if (!secret) {
    secret = Utilities.getUuid() + "-" + Utilities.getUuid();
    props.setProperty("CRM_TOKEN_SECRET", secret);
  }
  return secret;
}

function sha256_(str) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(str), Utilities.Charset.UTF_8);
  return bytes.map(b => ("0" + (b & 0xff).toString(16)).slice(-2)).join("");
}

function makeToken_(uid) {
  const exp = Date.now() + 30 * 24 * 60 * 60 * 1000; // 30 days
  const body = uid + "." + exp;
  const sig = sha256_(body + "." + getSecret_());
  return body + "." + sig;
}

function verifyToken_(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [uid, expStr, sig] = parts;
  if (Date.now() > Number(expStr)) return null;
  const expected = sha256_(uid + "." + expStr + "." + getSecret_());
  return sig === expected ? uid : null;
}

function getSheet_(ss, name, headers) {
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(headers);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, headers.length).setFontWeight("bold");
  }
  return sh;
}

function initAdminSheets_() {
  const adminSS = getAdminSS_();
  const uSh = getSheet_(adminSS, "Users", ["id", "email", "full_name", "password_hash", "role", "approved", "created_at"]);
  getSheet_(adminSS, "Settings", ["key", "value_json", "updated_at"]);

  // Auto-seed the single default Admin account if Users sheet is empty
  if (uSh.getLastRow() < 2) {
    uSh.appendRow([
      "admin_" + Utilities.getUuid().slice(0, 8),
      DEFAULT_ADMIN_EMAIL.toLowerCase(),
      DEFAULT_ADMIN_NAME,
      sha256_(DEFAULT_ADMIN_PASS),
      "admin",
      true,
      new Date().toISOString()
    ]);
  } else {
    // Auto-migrate legacy "darknil" admin row to nahiddigitalai@gmail.com if present
    const last = uSh.getLastRow();
    const emails = uSh.getRange(2, 2, last - 1, 1).getValues();
    for (let i = 0; i < emails.length; i++) {
      if (String(emails[i][0]).toLowerCase().trim() === "darknil") {
        uSh.getRange(i + 2, 2).setValue(DEFAULT_ADMIN_EMAIL.toLowerCase());
        break;
      }
    }
  }
}

function getLeadsTab_() {
  const leadsSS = getLeadsSS_();
  return getSheet_(leadsSS, "Leads", ["id", "name", "phone", "stage", "country", "assignee", "next", "updated_by", "updated_at", "data_json"]);
}

function readAllUsers_() {
  const sh = getSheet_(getAdminSS_(), "Users", ["id", "email", "full_name", "password_hash", "role", "approved", "created_at"]);
  const last = sh.getLastRow();
  if (last < 2) return [];
  const rows = sh.getRange(2, 1, last - 1, 7).getValues();
  return rows.map((r, idx) => ({
    row: idx + 2,
    id: String(r[0]),
    email: String(r[1]).toLowerCase().trim(),
    full_name: String(r[2]),
    password_hash: String(r[3]),
    role: String(r[4] || "staff").toLowerCase(),
    approved: r[5] === true || String(r[5]).toLowerCase() === "true",
    created_at: String(r[6] || "")
  }));
}

function safeUser_(u) {
  return {
    id: u.id,
    email: u.email,
    full_name: u.full_name,
    role: u.role,
    approved: u.approved || u.role === "admin",
    created_at: u.created_at
  };
}

function canSeeLead_(user, assignee) {
  if (user.role === "admin" || user.role === "moderator") return true;
  const a = String(assignee || "").trim().toLowerCase();
  return a === user.full_name.trim().toLowerCase() || a === user.email.trim().toLowerCase();
}

function jsonOut_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  initAdminSheets_();
  try { getLeadsTab_(); } catch (e) {}
  const leadsId = extractSheetId_(getLeadsSheetUrl_());
  return jsonOut_({
    ok: true,
    service: "Study Abroad Lead CRM (Dual Google Sheets Sync)",
    separate_leads_sheet: Boolean(leadsId && leadsId !== getAdminSS_().getId())
  });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    initAdminSheets_();

    const req = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    const action = req.action || "";

    // --- PUBLIC AUTH ACTIONS ---
    if (action === "signup") {
      const email = String(req.email || "").trim().toLowerCase();
      const password = String(req.password || "");
      const fullName = String(req.full_name || "").trim() || email.split("@")[0];

      if (!email || !email.includes("@")) return jsonOut_({ ok: false, error: "Please enter a valid email address." });
      if (email === DEFAULT_ADMIN_EMAIL.toLowerCase()) return jsonOut_({ ok: false, error: "This email is reserved for Admin." });
      if (password.length < 6) return jsonOut_({ ok: false, error: "Password must be at least 6 characters." });

      const users = readAllUsers_();
      if (users.some(u => u.email === email)) {
        return jsonOut_({ ok: false, error: "An account with this email already exists." });
      }

      const uid = "u_" + Utilities.getUuid().slice(0, 10);
      const uSh = getAdminSS_().getSheetByName("Users");
      uSh.appendRow([uid, email, fullName, sha256_(password), "staff", false, new Date().toISOString()]);

      return jsonOut_({
        ok: true,
        pending: true,
        user: { id: uid, email: email, full_name: fullName, role: "staff", approved: false }
      });
    }

    if (action === "login") {
      const email = String(req.email || "").trim().toLowerCase();
      const password = String(req.password || "");
      const users = readAllUsers_();
      const user = users.find(u => u.email === email);

      if (!user || user.password_hash !== sha256_(password)) {
        return jsonOut_({ ok: false, error: "Invalid email or password." });
      }

      const token = makeToken_(user.id);
      return jsonOut_({ ok: true, token: token, user: safeUser_(user) });
    }

    // --- AUTHENTICATED ACTIONS ---
    const uid = verifyToken_(req.token);
    if (!uid) return jsonOut_({ ok: false, error: "Session expired. Please sign in again.", authError: true });

    const users = readAllUsers_();
    const me = users.find(u => u.id === uid);
    if (!me) return jsonOut_({ ok: false, error: "This account was removed by the admin.", authError: true });

    if (action === "me") {
      return jsonOut_({ ok: true, user: safeUser_(me) });
    }

    // Gatekeeper: Block unapproved users from accessing any CRM data
    if (!me.approved && me.role !== "admin") {
      return jsonOut_({ ok: false, error: "Waiting for admin approval.", pending: true, user: safeUser_(me) });
    }

    // --- ADMIN: SET SEPARATE LEADS SHEET URL ---
    if (action === "set_leads_sheet") {
      if (me.role !== "admin") return jsonOut_({ ok: false, error: "Admin only." });
      const rawUrl = String(req.url || "").trim();
      const props = PropertiesService.getScriptProperties();

      if (!rawUrl) {
        props.deleteProperty("CRM_LEADS_SHEET_URL");
        return jsonOut_({ ok: true, leads_sheet_url: "", separated: false });
      }

      const sid = extractSheetId_(rawUrl);
      if (!sid) return jsonOut_({ ok: false, error: "Invalid Google Sheet URL or ID." });

      let targetSS;
      try {
        targetSS = SpreadsheetApp.openById(sid);
      } catch (err) {
        return jsonOut_({ ok: false, error: "Cannot open that Google Sheet. Make sure your Admin Google account has Edit access to it." });
      }

      getSheet_(targetSS, "Leads", ["id", "name", "phone", "stage", "country", "assignee", "next", "updated_by", "updated_at", "data_json"]);
      const canonicalUrl = targetSS.getUrl();
      props.setProperty("CRM_LEADS_SHEET_URL", canonicalUrl);

      return jsonOut_({
        ok: true,
        leads_sheet_url: canonicalUrl,
        leads_sheet_name: targetSS.getName(),
        separated: sid !== getAdminSS_().getId()
      });
    }

    // --- LOAD ALL DATA ---
    if (action === "load") {
      const lSh = getLeadsTab_();
      const lLast = lSh.getLastRow();
      const leads = [];
      if (lLast >= 2) {
        const rows = lSh.getRange(2, 1, lLast - 1, 10).getValues();
        for (let i = 0; i < rows.length; i++) {
          const assignee = String(rows[i][5] || "");
          if (!canSeeLead_(me, assignee)) continue;
          try {
            const obj = JSON.parse(String(rows[i][9] || "{}"));
            if (!obj.id) obj.id = String(rows[i][0]);
            leads.push(obj);
          } catch (err) {}
        }
      }

      const sSh = getAdminSS_().getSheetByName("Settings");
      const sLast = sSh.getLastRow();
      const settings = {};
      if (sLast >= 2) {
        const sRows = sSh.getRange(2, 1, sLast - 1, 2).getValues();
        for (let i = 0; i < sRows.length; i++) {
          try { settings[String(sRows[i][0])] = JSON.parse(String(sRows[i][1])); } catch (err) {}
        }
      }

      const out = { ok: true, user: safeUser_(me), leads: leads, settings: settings };
      if (me.role === "admin") {
        const adminSS = getAdminSS_();
        const leadsSS = getLeadsSS_();
        out.users = users.map(safeUser_);
        out.sheets = {
          admin_url: adminSS.getUrl(),
          admin_name: adminSS.getName(),
          leads_url: leadsSS.getUrl(),
          leads_name: leadsSS.getName(),
          separated: adminSS.getId() !== leadsSS.getId()
        };
      }
      return jsonOut_(out);
    }

    // --- UPSERT LEADS (Single or Bulk) ---
    if (action === "upsert_leads") {
      const incoming = Array.isArray(req.leads) ? req.leads : [];
      if (!incoming.length) return jsonOut_({ ok: true });

      const lSh = getLeadsTab_();
      const lLast = lSh.getLastRow();
      const existingMap = {};
      if (lLast >= 2) {
        const ids = lSh.getRange(2, 1, lLast - 1, 6).getValues();
        for (let i = 0; i < ids.length; i++) {
          existingMap[String(ids[i][0])] = { row: i + 2, assignee: String(ids[i][5] || "") };
        }
      }

      const nowIso = new Date().toISOString();
      const toAppend = [];

      for (let i = 0; i < incoming.length; i++) {
        const l = incoming[i];
        if (!l || !l.id) continue;
        if (me.role === "staff" && !l.assignee) l.assignee = me.full_name;
        if (!canSeeLead_(me, l.assignee)) continue;

        const rowVals = [
          String(l.id),
          String(l.name || ""),
          String(l.phone || ""),
          String(l.stage || "New"),
          String(l.country || ""),
          String(l.assignee || ""),
          String(l.next || ""),
          me.full_name,
          nowIso,
          JSON.stringify(l)
        ];

        const ex = existingMap[String(l.id)];
        if (ex) {
          if (!canSeeLead_(me, ex.assignee)) continue;
          lSh.getRange(ex.row, 1, 1, 10).setValues([rowVals]);
        } else {
          toAppend.push(rowVals);
        }
      }

      if (toAppend.length) {
        lSh.getRange(lSh.getLastRow() + 1, 1, toAppend.length, 10).setValues(toAppend);
      }

      return jsonOut_({ ok: true });
    }

    // --- DELETE LEADS (Admin only) ---
    if (action === "delete_leads") {
      if (me.role !== "admin") return jsonOut_({ ok: false, error: "Only Admin can delete leads." });
      const ids = new Set((req.ids || []).map(String));
      if (!ids.size) return jsonOut_({ ok: true });

      const lSh = getLeadsTab_();
      const lLast = lSh.getLastRow();
      if (lLast >= 2) {
        const vals = lSh.getRange(2, 1, lLast - 1, 1).getValues();
        for (let i = vals.length - 1; i >= 0; i--) {
          if (ids.has(String(vals[i][0]))) {
            lSh.deleteRow(i + 2);
          }
        }
      }
      return jsonOut_({ ok: true });
    }

    // --- SAVE SETTINGS (Admin only) ---
    if (action === "save_setting") {
      if (me.role !== "admin") return jsonOut_({ ok: false, error: "Only Admin can update shared settings." });
      const key = String(req.key || "").trim();
      if (!key) return jsonOut_({ ok: false, error: "Missing setting key." });

      const sSh = getAdminSS_().getSheetByName("Settings");
      const sLast = sSh.getLastRow();
      const valStr = JSON.stringify(req.value);
      const nowIso = new Date().toISOString();
      let found = false;

      if (sLast >= 2) {
        const keys = sSh.getRange(2, 1, sLast - 1, 1).getValues();
        for (let i = 0; i < keys.length; i++) {
          if (String(keys[i][0]) === key) {
            sSh.getRange(i + 2, 2, 1, 2).setValues([[valStr, nowIso]]);
            found = true;
            break;
          }
        }
      }
      if (!found) sSh.appendRow([key, valStr, nowIso]);
      return jsonOut_({ ok: true });
    }

    // --- ADMIN USER MANAGEMENT ---
    if (action === "list_users") {
      if (me.role !== "admin") return jsonOut_({ ok: false, error: "Admin only." });
      return jsonOut_({ ok: true, users: users.map(safeUser_) });
    }

    if (action === "update_user") {
      if (me.role !== "admin") return jsonOut_({ ok: false, error: "Admin only." });
      const target = users.find(u => u.id === String(req.uid));
      if (!target) return jsonOut_({ ok: false, error: "User not found." });
      if (target.id === me.id) return jsonOut_({ ok: false, error: "You cannot modify your own admin account." });

      const uSh = getAdminSS_().getSheetByName("Users");
      const patch = req.patch || {};
      if (patch.role && ["admin", "moderator", "staff"].includes(patch.role)) {
        uSh.getRange(target.row, 5).setValue(patch.role);
      }
      if (typeof patch.approved === "boolean") {
        uSh.getRange(target.row, 6).setValue(patch.approved);
      }
      return jsonOut_({ ok: true, users: readAllUsers_().map(safeUser_) });
    }

    if (action === "delete_user") {
      if (me.role !== "admin") return jsonOut_({ ok: false, error: "Admin only." });
      const target = users.find(u => u.id === String(req.uid));
      if (!target) return jsonOut_({ ok: false, error: "User not found." });
      if (target.id === me.id) return jsonOut_({ ok: false, error: "You cannot delete your own admin account." });

      const uSh = getAdminSS_().getSheetByName("Users");
      uSh.deleteRow(target.row);
      return jsonOut_({ ok: true, users: readAllUsers_().map(safeUser_) });
    }

    return jsonOut_({ ok: false, error: "Unknown action: " + action });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err && err.message ? err.message : err) });
  } finally {
    try { lock.releaseLock(); } catch (e) {}
  }
}
