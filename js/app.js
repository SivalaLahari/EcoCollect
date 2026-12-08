/* ===================================================================
   EcoCollect script, now connected to Supabase.
   0) CONFIG   1) HELPERS   2) AUTH (login, register, logout)
   3) ROUTER   4) DATA + RENDER   5) FORMS AND BUTTONS
   =================================================================== */

/* ---------- 0) CONFIG: your URL and key now live in js/config.js ---------- */
var configured = SUPABASE_URL.indexOf("https://") === 0 && SUPABASE_KEY.indexOf("PASTE") < 0;
var sb = (configured && window.supabase) ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY) : null; // "sb" talks to Supabase

var RATES = { "PET bottles": 12, "HDPE containers": 15, "Plastic packaging": 6, "Mixed recyclable plastic": 5 }; // sample ₹/kg (final reward is calculated by the database)
var STEPS = [
  ["📝", "Book", "Enter your plastic type, weight and pickup date."],
  ["🚚", "Collector accepts", "A nearby collector accepts your request."],
  ["⚖️", "Weigh and collect", "The collector weighs the plastic and marks it collected."],
  ["🎁", "Get your reward", "See your estimated reward (demo only)."]
];
var me = null;                          // the logged-in user's profile row from the database (id, full_name, email, phone, role)
var cache = { requests: [], users: [] }; // latest data fetched from the database

/* ---------- 1) HELPERS ---------- */
function $(id) { return document.getElementById(id); }
function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
function money(n) { return "₹" + Number(n || 0).toFixed(2); }
function tag(status) { return '<span class="tag ' + status + '">' + status + "</span>"; }
function toast(text) { var t = $("toast"); t.textContent = text; t.style.display = "block"; clearTimeout(toast.timer); toast.timer = setTimeout(function () { t.style.display = "none"; }, 2600); }
function showMsg(id, text, ok) { var m = $(id); m.textContent = text; m.className = "msg " + (ok ? "ok" : "err"); }
function table(headers, rows, emptyText) {
  if (!rows.length) return "<p>" + emptyText + "</p>";
  return "<table><thead><tr>" + headers.map(function (h) { return "<th>" + h + "</th>"; }).join("") + "</tr></thead><tbody>" + rows.join("") + "</tbody></table>";
}
function isEmail(v) { return /^\S+@\S+\.\S+$/.test(v); }
// Turn a database row into the shorter names the page code uses
function mapRow(r) { return { id: r.id, customerId: r.customer_id, name: r.customer_name, address: r.pickup_address, type: r.plastic_type, qty: Number(r.estimated_kg), date: r.pickup_date, status: r.status, actual: r.actual_kg == null ? null : Number(r.actual_kg), reward: r.reward_amount, collectorId: r.collector_id }; }

/* ---------- 2) AUTH ---------- */
// Ask the database who is logged in (the session is kept in the browser, so a refresh keeps you logged in)
async function loadMe() {
  me = null;
  var s = await sb.auth.getSession();
  var user = s.data.session && s.data.session.user;
  if (!user) return;
  var r = await sb.from("profiles").select("*").eq("id", user.id).single(); // role comes from the DATABASE
  if (!r.error) me = r.data;
}
function updateLoginForm() {
  var customer = $("role").value === "customer";
  $("modeBox").style.display = customer ? "block" : "none";
  $("regFields").style.display = (customer && $("mode").value === "register") ? "block" : "none";
}
$("role").addEventListener("change", updateLoginForm);
$("mode").addEventListener("change", updateLoginForm);
$("showPass").addEventListener("change", function () { $("lPass").type = this.checked ? "text" : "password"; });

$("loginForm").addEventListener("submit", async function (e) {
  e.preventDefault();
  if (!sb) return showMsg("loginMsg", "Add your Supabase URL and key in the CONFIG part of the script first.", false);
  var portal = $("role").value, email = $("lEmail").value.trim(), pass = $("lPass").value;
  var registering = portal === "customer" && $("mode").value === "register";
  if (!isEmail(email)) return showMsg("loginMsg", "Enter a valid email address.", false);
  if (pass.length < 6) return showMsg("loginMsg", "Password must be at least 6 characters.", false);
  var res;
  if (registering) {
    var name = $("lName").value.trim(), phone = $("lPhone").value.trim();
    if (!name) return showMsg("loginMsg", "Please enter your full name.", false);
    if (!/^\d{10}$/.test(phone)) return showMsg("loginMsg", "Phone must be exactly 10 digits.", false);
    res = await sb.auth.signUp({ email: email, password: pass, options: { data: { full_name: name, phone: phone } } });
    if (res.error) return showMsg("loginMsg", res.error.message, false);
    if (!res.data.session) return showMsg("loginMsg", "Account created. Check your email to confirm it, then log in.", true);
  } else {
    res = await sb.auth.signInWithPassword({ email: email, password: pass });
    if (res.error) return showMsg("loginMsg", "Login failed: " + res.error.message, false);
  }
  await loadMe();
  if (!me) { await sb.auth.signOut(); return showMsg("loginMsg", "Your profile could not be loaded. Did you run setup.sql?", false); }
  if (me.role !== portal) { // wrong portal: log out again
    var actual = me.role; await sb.auth.signOut(); me = null;
    return showMsg("loginMsg", "This is a " + actual + " account. Choose the “" + actual + "” login type.", false);
  }
  $("lPass").value = ""; $("loginMsg").className = "msg"; toast("Logged in");
  location.hash = "#" + me.role; route();
});

$("forgotBtn").addEventListener("click", async function () {
  if (!sb) return showMsg("loginMsg", "Add your Supabase URL and key first.", false);
  var email = $("lEmail").value.trim();
  if (!isEmail(email)) return showMsg("loginMsg", "Type your email above first, then click Forgot password.", false);
  var r = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.href.split("#")[0] });
  if (r.error) return showMsg("loginMsg", r.error.message, false);
  showMsg("loginMsg", "If that email has an account, a reset link is on its way.", true);
});

// Page opened from the reset link: let the person choose a new password
$("resetForm").addEventListener("submit", async function (e) {
  e.preventDefault();
  var p = $("newPass").value;
  if (p.length < 6) return showMsg("resetMsg", "Password must be at least 6 characters.", false);
  var r = await sb.auth.updateUser({ password: p });
  if (r.error) return showMsg("resetMsg", r.error.message, false);
  showMsg("resetMsg", "Password updated. You can now log in with it.", true);
  await sb.auth.signOut(); me = null; $("newPass").value = "";
});

$("logoutBtn").addEventListener("click", async function () {
  await sb.auth.signOut(); me = null; $("pName").value = ""; location.hash = "#home"; route(); toast("Logged out");
});

/* ---------- 3) ROUTER ---------- */
async function route() {
  var page = location.hash.slice(1) || "home";
  if (!document.querySelector('[data-page="' + page + '"]')) page = "home";
  if (page === "customer" || page === "collector" || page === "admin") {
    if (!me) page = "login";
    else if (me.role !== page) { page = me.role; location.hash = "#" + page; } // send people to THEIR dashboard
  }
  document.querySelectorAll("section.page").forEach(function (s) { s.classList.toggle("active", s.dataset.page === page); });
  document.querySelectorAll("nav a.nl").forEach(function (a) { a.classList.toggle("on", a.getAttribute("href") === "#" + page); });
  $("loginLink").textContent = me ? "My dashboard" : "Login";
  $("loginLink").setAttribute("href", me ? "#" + me.role : "#login");
  $("logoutBtn").style.display = me ? "inline-block" : "none";
  $("cfgWarn").className = configured ? "msg" : "msg err";
  $("cfgWarn").textContent = configured ? "" : "Supabase is not connected yet. Paste your project URL and publishable key into the CONFIG part of the script.";
  window.scrollTo(0, 0);
  await renderPage(page);
}
window.addEventListener("hashchange", route);

/* ---------- 4) DATA + RENDER ---------- */
async function fetchRequests() {
  var q = sb.from("pickup_requests").select("*").order("created_at", { ascending: false });
  if (me.role === "customer") q = q.eq("customer_id", me.id); // (the database enforces this too)
  var r = await q;
  if (r.error) { toast(r.error.message); return; }
  cache.requests = r.data.map(mapRow);
}
async function fetchUsers() {
  var r = await sb.from("profiles").select("*").order("created_at", { ascending: true });
  if (r.error) { toast(r.error.message); return; }
  cache.users = r.data;
}
function renderSteps(id) {
  $(id).innerHTML = STEPS.map(function (s, i) { return '<div class="card"><div class="ico">' + s[0] + "</div><h3>" + (i + 1) + ". " + s[1] + "</h3><p>" + s[2] + "</p></div>"; }).join("");
}
async function renderPage(page) {
  if (page === "home") renderSteps("homeSteps");
  if (page === "how") renderSteps("howSteps");
  if (!sb || !me) return;
  if (page === "customer") await renderCustomer();
  if (page === "collector") await renderCollector();
  if (page === "admin") await renderAdmin();
}
async function renderCustomer() {
  $("profile").innerHTML = "<p><b>" + esc(me.full_name) + "</b><br>Email: " + esc(me.email) + "<br>Phone: " + esc(me.phone) + "</p>";
  if (!$("pName").value) { $("pName").value = me.full_name || ""; $("pPhone").value = me.phone || ""; }
  $("pPhone").readOnly = true; // phone comes from your profile
  $("pDate").min = new Date().toISOString().slice(0, 10);
  await fetchRequests();
  $("history").innerHTML = table(["Date", "Type", "Est. kg", "Status", "Reward (demo)"], cache.requests.map(function (r) {
    var rw = r.status === "Collected" ? money(r.reward) + " (actual)" : money(r.qty * RATES[r.type]) + " (estimate)";
    return "<tr><td>" + r.date + "</td><td>" + r.type + "</td><td>" + r.qty + "</td><td>" + tag(r.status) + "</td><td>" + rw + "</td></tr>";
  }), "No requests yet. Book your first pickup above.");
}
async function renderCollector() {
  $("rateInfo").textContent = "Rates per kg: " + Object.keys(RATES).map(function (k) { return k + " ₹" + RATES[k]; }).join(", ") + ". The database calculates the final reward.";
  await fetchRequests();
  var cols = ["Customer", "Address", "Type", "Est. kg", "Date"];
  var pend = cache.requests.filter(function (r) { return r.status === "Pending"; });
  $("available").innerHTML = table(cols.concat("Action"), pend.map(function (r) {
    return "<tr><td>" + esc(r.name) + "</td><td>" + esc(r.address) + "</td><td>" + r.type + "</td><td>" + r.qty + "</td><td>" + r.date + '</td><td><button class="btn sm" data-act="accept" data-id="' + r.id + '">Accept</button></td></tr>';
  }), "No pending requests right now.");
  var acc = cache.requests.filter(function (r) { return r.status === "Accepted" && r.collectorId === me.id; });
  $("accepted").innerHTML = table(cols.concat("Actual kg", "Action"), acc.map(function (r) {
    return "<tr><td>" + esc(r.name) + "</td><td>" + esc(r.address) + "</td><td>" + r.type + "</td><td>" + r.qty + "</td><td>" + r.date + '</td><td><input type="number" min="0.1" step="0.1" id="w_' + r.id + '" aria-label="Actual weight in kg" style="width:90px"></td><td><button class="btn sm" data-act="collect" data-id="' + r.id + '">Mark collected</button></td></tr>';
  }), "No accepted pickups. Accept one above.");
  var done = cache.requests.filter(function (r) { return r.status === "Collected" && r.collectorId === me.id; });
  $("completed").innerHTML = table(["Customer", "Type", "Actual kg", "Reward (demo)"], done.map(function (r) {
    return "<tr><td>" + esc(r.name) + "</td><td>" + r.type + "</td><td>" + r.actual + "</td><td>" + money(r.reward) + "</td></tr>";
  }), "Nothing collected yet.");
}
async function renderAdmin() {
  await Promise.all([fetchRequests(), fetchUsers()]);
  var reqs = cache.requests, done = reqs.filter(function (r) { return r.status === "Collected"; });
  var kg = done.reduce(function (sum, r) { return sum + (r.actual || 0); }, 0);
  function count(role) { return cache.users.filter(function (u) { return u.role === role; }).length; }
  var stats = [["Registered customers", count("customer")], ["Collectors", count("collector")], ["Total requests", reqs.length],
    ["Pending requests", reqs.filter(function (r) { return r.status === "Pending"; }).length], ["Completed pickups", done.length], ["Plastic collected", kg.toFixed(1) + " kg"]];
  $("adminStats").innerHTML = stats.map(function (s) { return '<div class="card stat"><b>' + s[1] + "</b>" + s[0] + "</div>"; }).join("");
  $("adminTable").innerHTML = table(["Customer", "Type", "Est. kg", "Actual kg", "Date", "Status", "Change status"], reqs.map(function (r) {
    var opts = ["Pending", "Accepted", "Collected"].map(function (s) { return "<option" + (s === r.status ? " selected" : "") + ">" + s + "</option>"; }).join("");
    return "<tr><td>" + esc(r.name) + "</td><td>" + r.type + "</td><td>" + r.qty + "</td><td>" + (r.actual == null ? "–" : r.actual) + "</td><td>" + r.date + "</td><td>" + tag(r.status) + '</td><td><select data-admin-status="' + r.id + '" aria-label="Status">' + opts + "</select></td></tr>";
  }), "No requests yet.");
  $("adminUsers").innerHTML = table(["Name", "Email", "Phone", "Joined", "Role"], cache.users.map(function (u) {
    var opts = ["customer", "collector", "admin"].map(function (s) { return "<option" + (s === u.role ? " selected" : "") + ">" + s + "</option>"; }).join("");
    return "<tr><td>" + esc(u.full_name) + "</td><td>" + esc(u.email) + "</td><td>" + esc(u.phone) + "</td><td>" + u.created_at.slice(0, 10) + '</td><td><select data-role-user="' + u.id + '" aria-label="Role"' + (u.id === me.id ? " disabled" : "") + ">" + opts + "</select></td></tr>";
  }), "No users yet.");
}

/* ---------- 5) FORMS AND BUTTONS ---------- */
$("pickupForm").addEventListener("submit", async function (e) {
  e.preventDefault();
  var name = $("pName").value.trim(), addr = $("pAddr").value.trim();
  var type = $("pType").value, qty = parseFloat($("pQty").value), date = $("pDate").value;
  var today = new Date().toISOString().slice(0, 10);
  if (!name || !addr) return showMsg("pickupMsg", "Name and pickup address are required.", false);
  if (!type) return showMsg("pickupMsg", "Please choose a plastic type.", false);
  if (!(qty > 0)) return showMsg("pickupMsg", "Enter an estimated quantity above 0 kg.", false);
  if (!date || date < today) return showMsg("pickupMsg", "Choose a pickup date from today onwards.", false);
  var r = await sb.from("pickup_requests").insert({ customer_id: me.id, customer_name: name, pickup_address: addr, plastic_type: type, estimated_kg: qty, pickup_date: date });
  if (r.error) return showMsg("pickupMsg", "Could not save: " + r.error.message, false);
  $("pType").value = ""; $("pQty").value = ""; $("pDate").value = "";
  showMsg("pickupMsg", "Request submitted. Estimated reward: " + money(qty * RATES[type]) + " (demo rate).", true);
  renderCustomer();
});

async function collectorClick(e) {
  var btn = e.target.closest("button[data-act]"); if (!btn) return;
  var id = btn.dataset.id;
  if (btn.dataset.act === "accept") {
    var a = await sb.from("pickup_requests").update({ status: "Accepted", collector_id: me.id }).eq("id", id).eq("status", "Pending").select();
    if (a.error || !a.data.length) toast("Could not accept (maybe someone else took it)"); else toast("Request accepted");
  }
  if (btn.dataset.act === "collect") {
    var w = parseFloat($("w_" + id).value);
    if (!(w > 0)) return toast("Enter the actual weight in kg first");
    var c = await sb.from("pickup_requests").update({ status: "Collected", actual_kg: w }).eq("id", id).eq("collector_id", me.id).select();
    if (c.error || !c.data.length) toast("Could not update this pickup"); else toast("Collected. Reward " + money(c.data[0].reward_amount) + " (demo)");
  }
  renderCollector();
}
$("available").addEventListener("click", collectorClick);
$("accepted").addEventListener("click", collectorClick);

$("adminTable").addEventListener("change", async function (e) {
  var id = e.target.dataset.adminStatus; if (!id) return;
  var req = cache.requests.filter(function (r) { return r.id === id; })[0];
  var patch = { status: e.target.value };
  if (patch.status === "Collected") patch.actual_kg = req.actual || req.qty; // demo shortcut
  if (patch.status !== "Collected") patch.actual_kg = null;
  var r = await sb.from("pickup_requests").update(patch).eq("id", id);
  toast(r.error ? r.error.message : "Status updated"); renderAdmin();
});
$("adminUsers").addEventListener("change", async function (e) {
  var id = e.target.dataset.roleUser; if (!id) return;
  var r = await sb.from("profiles").update({ role: e.target.value }).eq("id", id);
  toast(r.error ? r.error.message : "Role updated"); renderAdmin();
});

$("contactForm").addEventListener("submit", function (e) {
  e.preventDefault();
  if (!$("cName").value.trim() || !isEmail($("cEmail").value.trim()) || !$("cMsg").value.trim())
    return showMsg("contactMsg", "Please fill in your name, a valid email and a message.", false);
  showMsg("contactMsg", "Thanks! This is a demo, so your message was not actually sent.", true); this.reset();
});

/* ---------- START ---------- */
(async function start() {
  if (sb) {
    sb.auth.onAuthStateChange(function (event) { if (event === "PASSWORD_RECOVERY") { location.hash = "#reset"; } });
    await loadMe();
  }
  route();
})();
