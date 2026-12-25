
"use strict";

/* =====================================
   MKB ACCOUNTING
   CORE DATABASE & MASTER ACCOUNTS
===================================== */

const $ = id => document.getElementById(id);

const KEY = "MKB_ACCOUNTING_NEW_V1";

const uid = () => crypto.randomUUID();

const num = v => Number(v) || 0;

const round = v => Math.round(v * 100) / 100;

const money = v =>
    Math.trunc(num(v)).toLocaleString("en-PK");

const today = () => {
    const d = new Date();
    return d.getFullYear() + "-" +
        String(d.getMonth() + 1).padStart(2, "0") + "-" +
        String(d.getDate()).padStart(2, "0");
};

const esc = v => String(v ?? "").replace(
    /[&<>"']/g,
    c => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[c]
);

const balance = v =>
    `<span class="${v < 0 ? "negative" :
        v > 0 ? "positive" : "zero"}">
        ${money(v)}
    </span>`;

const taxNames = {
    royalty: "ROYALTY",
    fbr: "FBR TAX",
    baloch: "BALOUCH TAX",
    jamadari: "JAMADARI"
};

const accountTypes = [
    "Customer",
    "Supplier",
    "Payable",
    "Expense",
    "Income",
    "Cash",
    "Bank",
    "Asset",
    "Capital",
    "Other"
];

/* DATABASE */

function initialData() {
    return {
        version: 1,

        rates: {
            royalty: 2422.50,
            fbr: 1138,
            baloch: 250,
            jamadari: 4200
        },

        accounts: [
            {id:"cash", name:"CASH IN HAND", type:"Cash", city:"", phone:"", opening:0},
            {id:"mcb", name:"MCB BANK", type:"Bank", city:"", phone:"", opening:0},
            {id:"meezan", name:"MEEZAN BANK", type:"Bank", city:"", phone:"", opening:0},
            {id:"royalty", name:"ROYALTY", type:"Payable", city:"", phone:"", opening:0},
            {id:"fbr", name:"FBR TAX", type:"Payable", city:"", phone:"", opening:0},
            {id:"baloch", name:"BALOUCH TAX", type:"Payable", city:"", phone:"", opening:0},
            {id:"jamadari", name:"JAMADARI", type:"Payable", city:"", phone:"", opening:0},
            {id:"saafi", name:"SAAFI SALE", type:"Income", city:"", phone:"", opening:0}
        ],

        cities: [],

        items: [
            {id:"coal", name:"COAL", rate:0}
        ],

        sales: [],
        cash: [],
        history: []
    };
}

let db;

try {
    const saved = localStorage.getItem(KEY);
    db = saved ? JSON.parse(saved) : initialData();

    if (!Array.isArray(db.accounts) ||
        !Array.isArray(db.sales) ||
        !Array.isArray(db.cash)) {
        throw new Error("Invalid database");
    }

} catch (error) {
    alert("Database could not be opened. Existing data has not been deleted.");
    throw error;
}

function saveData() {
    try {
        localStorage.setItem(KEY, JSON.stringify(db));
        $("app-status").textContent = "Saved";
        refreshDashboard();
        return true;
    } catch (error) {
        alert("Data could not be saved. Please check device storage.");
        return false;
    }
}

function changeData(action, update) {
    const previous = JSON.stringify(db);

    try {
        update();

        db.history.push({
            id: uid(),
            date: new Date().toISOString(),
            action
        });

        if (!saveData()) {
            db = JSON.parse(previous);
            return false;
        }

        return true;

    } catch (error) {
        db = JSON.parse(previous);
        alert(error.message);
        return false;
    }
}

function getAccount(id) {
    return db.accounts.find(a => a.id === id);
}

function accountName(id) {
    return getAccount(id)?.name || "";
}

/* ACCOUNTING CALCULATIONS */

function saleCalc(s) {
    const gross = Array.isArray(s.items)
        ? round(s.items.reduce(
            (total, item) =>
                total + num(item.ton) * num(item.rate), 0
        ))
        : round(num(s.ton) * num(s.rate));

    const ton = Array.isArray(s.items)
        ? s.items.reduce(
            (total, item) => total + num(item.ton), 0
        )
        : num(s.ton);

    const taxes = {};

    for (const key of Object.keys(taxNames)) {
        taxes[key] = round(ton * num(s.rates?.[key]));
    }

    const totalTax = round(
        Object.values(taxes).reduce((a, b) => a + b, 0)
    );

    return {
        ton,
        gross,
        taxes,
        totalTax,
        saafi: round(gross - totalTax)
    };
}

/* AUTOMATIC LEDGER POSTING */

function postings() {
    const rows = [];

    function add(date, account, details, debit, credit, source) {
        rows.push({
            date,
            account,
            details,
            debit: round(debit),
            credit: round(credit),
            source
        });
    }

    for (const s of db.sales) {
        const c = saleCalc(s);

        add(
            s.date,
            s.customer,
            s.vehicle || "Coal Sale",
            c.gross,
            0,
            s.id
        );

        for (const key of Object.keys(taxNames)) {
            add(
                s.date,
                key,
                s.vehicle || "Coal Sale",
                0,
                c.taxes[key],
                s.id
            );
        }

        add(
            s.date,
            "saafi",
            s.vehicle || "Coal Sale",
            0,
            c.saafi,
            s.id
        );
    }

    for (const book of db.cash) {
        for (const row of book.rows || []) {
            add(
                book.date,
                row.account,
                row.details,
                num(row.out),
                num(row.in),
                book.id
            );

            add(
                book.date,
                book.fund,
                row.details,
                num(row.in),
                num(row.out),
                book.id
            );
        }
    }

    return rows.sort(
        (a, b) => String(a.date).localeCompare(String(b.date))
    );
}

function accountBalance(id, endDate = "") {
    const account = getAccount(id);

    if (!account) return 0;

    let total = num(account.opening);

    for (const p of postings()) {
        if (p.account !== id) continue;
        if (endDate && p.date > endDate) continue;

        total += p.debit - p.credit;
    }

    return round(total);
}

/* DASHBOARD */

function refreshDashboard() {
    let cash = 0;
    let receivable = 0;
    let payable = 0;

    for (const a of db.accounts) {
        const b = accountBalance(a.id);

        if (a.type === "Cash") cash += b;

        if (a.type === "Customer" && b > 0) {
            receivable += b;
        }

        if (
            ["Customer", "Supplier", "Payable"].includes(a.type)
            && b < 0
        ) {
            payable += Math.abs(b);
        }
    }

    $("cash-balance").innerHTML = balance(cash);
    $("receivable-balance").innerHTML = balance(receivable);
    $("payable-balance").innerHTML = balance(-payable);
}

/* PAGE SYSTEM */

function content(title, html) {
    $("home-page").hidden = true;
    $("work-page").hidden = false;
    $("page-title").textContent = title;
    $("page-content").innerHTML = html;
    window.scrollTo(0, 0);
}

function homePage() {
    $("work-page").hidden = true;
    $("home-page").hidden = false;
    $("page-content").innerHTML = "";
    refreshDashboard();
}

function table(headers, rows, footer = "") {
    return `
        <div class="table-wrap">
            <table>
                <thead>
                    <tr>
                        ${headers.map(h => `<th>${esc(h)}</th>`).join("")}
                    </tr>
                </thead>
                <tbody>
                    ${rows.map(row => `
                        <tr>
                            ${row.map(cell => `<td>${cell}</td>`).join("")}
                        </tr>
                    `).join("")}
                </tbody>
                ${footer ? `<tfoot>${footer}</tfoot>` : ""}
            </table>
        </div>
    `;
}

/* MASTER ACCOUNT FORM */

function accountForm(id = "") {
    const old = getAccount(id);

    const a = old || {
        name: "",
        type: "Customer",
        city: "",
        phone: "",
        opening: 0,
        remarks: ""
    };

    const protectedIds = [
        "cash", "mcb", "meezan",
        "royalty", "fbr", "baloch",
        "jamadari", "saafi"
    ];

    const locked = protectedIds.includes(id);

    content(old ? "UPDATE ACCOUNT" : "NEW ACCOUNT", `

        <form id="account-form">

            <div class="form-grid">

                <div>
                    <label>Account Type</label>
                    <select id="a-type" ${locked ? "disabled" : ""}>
                        ${accountTypes.map(t => `
                            <option ${a.type === t ? "selected" : ""}>
                                ${t}
                            </option>
                        `).join("")}
                    </select>
                </div>

                <div>
                    <label>Account / Customer Name</label>
                    <input id="a-name" required
                        value="${esc(a.name)}">
                </div>

                <div>
                    <label>City Name</label>
                    <input id="a-city" list="city-list"
                        value="${esc(a.city)}">

                    <datalist id="city-list">
                        ${db.cities.map(c => `
                            <option value="${esc(c.name)}"></option>
                        `).join("")}
                    </datalist>
                </div>

                <div>
                    <label>Phone Number</label>
                    <input id="a-phone" type="tel"
                        value="${esc(a.phone)}">
                </div>

                <div>
                    <label>Opening Banam (Debit)</label>
                    <input id="a-debit" type="number"
                        min="0" step="0.01"
                        value="${Math.max(0, num(a.opening))}">
                </div>

                <div>
                    <label>Opening Jama (Credit)</label>
                    <input id="a-credit" type="number"
                        min="0" step="0.01"
                        value="${Math.max(0, -num(a.opening))}">
                </div>

                <div>
                    <label>Remarks</label>
                    <textarea id="a-remarks">${esc(a.remarks)}</textarea>
                </div>

            </div>

            <div class="actions">
                <button type="submit" class="save">
                    ${old ? "Update" : "Save Account"}
                </button>

                <button type="button" id="a-refresh">
                    Refresh
                </button>

                <button type="button" id="a-list">
                    Account List
                </button>
            </div>

        </form>
    `);

    $("a-refresh").onclick = () => accountForm(id);
    $("a-list").onclick = accountsPage;

    $("account-form").onsubmit = e => {
        e.preventDefault();

        const name = $("a-name").value.trim();
        const city = $("a-city").value.trim();
        const debit = num($("a-debit").value);
        const credit = num($("a-credit").value);

        if (!name) {
            alert("Enter account name");
            return;
        }

        if (debit > 0 && credit > 0) {
            alert("Enter either Banam or Jama opening balance");
            return;
        }

        const duplicate = db.accounts.some(
            x => x.id !== id &&
            x.name.trim().toLowerCase() === name.toLowerCase()
        );

        if (duplicate) {
            alert("Account already exists");
            return;
        }

        const item = {
            ...a,
            id: id || uid(),
            name,
            type: $("a-type").value,
            city,
            phone: $("a-phone").value.trim(),
            opening: round(debit - credit),
            remarks: $("a-remarks").value.trim()
        };

        const saved = changeData(
            old ? "Account Updated: " + name :
                  "Account Created: " + name,
            () => {
                if (old) {
                    db.accounts = db.accounts.map(
                        x => x.id === id ? item : x
                    );
                } else {
                    db.accounts.push(item);
                }

                if (city && !db.cities.some(
                    c => c.name.toLowerCase() === city.toLowerCase()
                )) {
                    db.cities.push({
                        id: uid(),
                        name: city
                    });
                }
            }
        );

        if (saved) {
            alert("Account saved successfully");
            accountForm();
        }
    };
}

/* ACCOUNT LIST */

function accountsPage() {
    content("ACCOUNT LIST", `

        <div class="form-grid">

            <div>
                <label>Find Account</label>
                <input id="account-search"
                    placeholder="Enter account name">
            </div>

            <div>
                <label>Account Type</label>
                <select id="account-filter">
                    <option value="">All Accounts</option>
                    ${accountTypes.map(t =>
                        `<option>${esc(t)}</option>`
                    ).join("")}
                </select>
            </div>

        </div>

        <div class="actions">
            <button id="new-account-btn" class="save">
                New Account
            </button>
        </div>

        <div id="account-table"></div>
    `);

    function render() {
        const q = $("account-search").value.toLowerCase().trim();
        const type = $("account-filter").value;

        const list = db.accounts
            .filter(a =>
                a.name.toLowerCase().includes(q) &&
                (!type || a.type === type)
            )
            .sort((a, b) => a.name.localeCompare(b.name));

        $("account-table").innerHTML = table(
            [
                "Account Name",
                "Type",
                "City",
                "Phone",
                "Opening",
                "Balance",
                "Action"
            ],
            list.map(a => [
                esc(a.name),
                esc(a.type),
                esc(a.city),
                esc(a.phone),
                balance(a.opening),
                balance(accountBalance(a.id)),
                `<button class="btn"
                    data-edit-account="${esc(a.id)}">
                    Edit
                </button>`
            ])
        );
    }

    $("account-search").oninput = render;
    $("account-filter").onchange = render;
    $("new-account-btn").onclick = () => accountForm();

    render();
}

/* CITY MASTER */

function citiesPage() {
    content("CITY MASTER", `

        <form id="city-form">

            <div class="form-grid">
                <div>
                    <label>City Name</label>
                    <input id="city-name" required>
                </div>
            </div>

            <div class="actions">
                <button class="save">Save City</button>
            </div>

        </form>

        ${table(
            ["Sr.", "City Name"],
            db.cities.map((c, i) => [
                i + 1,
                esc(c.name)
            ])
        )}
    `);

    $("city-form").onsubmit = e => {
        e.preventDefault();

        const name = $("city-name").value.trim();

        if (!name) return;

        if (db.cities.some(
            c => c.name.toLowerCase() === name.toLowerCase()
        )) {
            alert("City already exists");
            return;
        }

        if (changeData("City Created: " + name, () => {
            db.cities.push({id: uid(), name});
        })) {
            citiesPage();
        }
    };
}

/* ITEM MASTER */

function itemsPage(id = "") {
    const item = db.items.find(i => i.id === id);

    content("ITEM MASTER", `

        <form id="item-form">

            <div class="form-grid">

                <div>
                    <label>Item Name</label>
                    <input id="item-name" required
                        value="${esc(item?.name || "")}">
                </div>

                <div>
                    <label>Sale Rate Per Ton</label>
                    <input id="item-rate" type="number"
                        min="0" step="0.01"
                        value="${num(item?.rate)}">
                </div>

            </div>

            <div class="actions">
                <button class="save">
                    ${item ? "Update Item" : "Save Item"}
                </button>
            </div>

        </form>

        ${table(
            ["Item Name", "Sale Rate", "Action"],
            db.items.map(i => [
                esc(i.name),
                money(i.rate),
                `<button class="btn"
                    data-edit-item="${esc(i.id)}">
                    Edit
                </button>`
            ])
        )}
    `);

    $("item-form").onsubmit = e => {
        e.preventDefault();

        const name = $("item-name").value.trim();
        const rate = num($("item-rate").value);

        if (!name) return;

        if (db.items.some(
            i => i.id !== id &&
            i.name.toLowerCase() === name.toLowerCase()
        )) {
            alert("Item already exists");
            return;
        }

        if (changeData("Item Saved: " + name, () => {
            const next = {
                id: id || uid(),
                name,
                rate
            };

            if (item) {
                db.items = db.items.map(
                    i => i.id === id ? next : i
                );
            } else {
                db.items.push(next);
            }
        })) {
            itemsPage();
        }
    };
}

/* TAX SETTINGS */

function settingsPage() {
    content("TAX SETTINGS", `

        <form id="settings-form">

            <div class="form-grid">

                ${Object.keys(taxNames).map(key => `
                    <div>
                        <label>${esc(taxNames[key])} / Ton</label>
                        <input id="rate-${key}"
                            type="number"
                            min="0" step="0.01"
                            required
                            value="${num(db.rates[key])}">
                    </div>
                `).join("")}

            </div>

            <div class="actions">
                <button class="save">Save Settings</button>
            </div>

        </form>
    `);

    $("settings-form").onsubmit = e => {
        e.preventDefault();

        if (changeData("Tax Rates Updated", () => {
            for (const key of Object.keys(taxNames)) {
                db.rates[key] = num($("rate-" + key).value);
            }
        })) {
            alert("Settings saved");
        }
    };
}

/* BACKUP */

function backupPage() {
    content("DATA BACKUP", `
        <p>Download a private backup of your accounting data.</p>

        <div class="actions">
            <button id="download-backup" class="save">
                Download Backup
            </button>
        </div>
    `);

    $("download-backup").onclick = () => {
        const blob = new Blob(
            [JSON.stringify(db, null, 2)],
            {type: "application/json"}
        );

        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");

        link.href = url;
        link.download = "MKB-New-Backup-" + today() + ".json";
        link.click();

        setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
}

/* PAGE ROUTING */

const pages = {
    home: homePage,
    "new-account": () => accountForm(),
    accounts: accountsPage,
    cities: citiesPage,
    items: () => itemsPage(),
    settings: settingsPage,
    backup: backupPage
};

function openPage(page) {
    if (pages[page]) {
        pages[page]();
    } else {
        content("MKB ACCOUNTING", `
            <p>This module will be added in the next coding stage.</p>
        `);
    }
}

/* BUTTON EVENTS */

document.addEventListener("click", e => {
    const page = e.target.closest("[data-page]");

    if (page) {
        openPage(page.dataset.page);
        page.blur();
        return;
    }

    const account = e.target.closest("[data-edit-account]");

    if (account) {
        accountForm(account.dataset.editAccount);
        return;
    }

    const item = e.target.closest("[data-edit-item]");

    if (item) {
        itemsPage(item.dataset.editItem);
    }
});

/* APPLICATION START */

$("current-date").textContent =
    today().split("-").reverse().join("/");

$("sync-status").textContent = "Local Mode";

$("app-status").textContent = "Ready";

homePage();

/* =====================================
   MKB ACCOUNTING
   SALE ENTRY MODULE
===================================== */

function nextSaleNumber() {
    return Math.max(
        0,
        ...db.sales.map(s => num(s.transNo))
    ) + 1;
}

function saleForm(id = "") {

    const old = db.sales.find(s => s.id === id);

    const s = old || {
        transNo: nextSaleNumber(),
        date: today(),
        customer: "",
        vehicle: "",
        mine: "1",
        remarks: "",
        rates: {...db.rates},
        items: []
    };

    const customers = db.accounts
        .filter(a => a.type === "Customer")
        .sort((a, b) => a.name.localeCompare(b.name));

    content("SALE ENTRY", `

        <form id="sale-form">

            <div class="form-grid">

                <div>
                    <label>Trans ID</label>
                    <input id="s-trans"
                        value="${num(s.transNo)}" readonly>
                </div>

                <div>
                    <label>Date</label>
                    <input id="s-date" type="date"
                        value="${esc(s.date)}" required>
                </div>

                <div>
                    <label>Customer Name</label>
                    <input id="s-customer"
                        list="sale-customers"
                        value="${esc(accountName(s.customer))}"
                        autocomplete="off" required>

                    <datalist id="sale-customers">
                        ${customers.map(a => `
                            <option value="${esc(a.name)}"></option>
                        `).join("")}
                    </datalist>
                </div>

                <div>
                    <label>City Name</label>
                    <input id="s-city" readonly>
                </div>

                <div>
                    <label>Phone Number</label>
                    <input id="s-phone" readonly>
                </div>

                <div>
                    <label>Customer Balance</label>
                    <div id="s-balance"
                        style="padding:10px;background:#eef2f6;
                        font-size:20px;font-weight:bold">
                        0
                    </div>
                </div>

                <div>
                    <label>Vehicle Number</label>
                    <input id="s-vehicle"
                        value="${esc(s.vehicle)}" required>
                </div>

                <div>
                    <label>Mine Number</label>
                    <select id="s-mine">
                        ${["1","2","1+2"].map(m => `
                            <option ${String(s.mine) === m ?
                                "selected" : ""}>${m}</option>
                        `).join("")}
                    </select>
                </div>

                <div>
                    <label>Total Ton</label>
                    <input id="s-total-ton" readonly>
                </div>

            </div>

            <div class="table-wrap">

                <table>

                    <thead>
                        <tr>
                            <th>Item Name</th>
                            <th>Ton</th>
                            <th>Rate</th>
                            <th>Amount</th>
                            <th>Action</th>
                        </tr>
                    </thead>

                    <tbody id="sale-items"></tbody>

                </table>

            </div>

            <button type="button"
                class="btn" id="add-sale-item">
                + Add Item
            </button>

            <div class="form-grid" style="margin-top:20px">

                <div>
                    <label>Remarks</label>
                    <textarea id="s-remarks">${esc(s.remarks)}</textarea>
                </div>

            </div>

            <div class="table-wrap">

                <table>

                    <thead>
                        <tr>
                            <th>Particulars</th>
                            <th>Rate / Ton</th>
                            <th>Amount (Rs.)</th>
                        </tr>
                    </thead>

                    <tbody>

                        <tr>
                            <td><strong>Grand Total</strong></td>
                            <td></td>
                            <td id="s-gross" class="amount">0</td>
                        </tr>

                        ${Object.keys(taxNames).map(key => `
                            <tr>
                                <td>${esc(taxNames[key])}</td>

                                <td>
                                    <input
                                        id="s-rate-${key}"
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        required
                                        value="${num(s.rates?.[key])}">
                                </td>

                                <td id="s-tax-${key}"
                                    class="amount">0</td>
                            </tr>
                        `).join("")}

                    </tbody>

                    <tfoot>
                        <tr>
                            <td colspan="2">SAAFI SALE</td>
                            <td id="s-saafi"
                                class="amount">0</td>
                        </tr>
                    </tfoot>

                </table>

            </div>

            <div class="actions">

                <button type="submit" class="save">
                    ${old ? "Update" : "Save"}
                </button>

                <button type="button" id="s-refresh">
                    Refresh
                </button>

                ${old ? `
                    <button type="button"
                        class="delete" id="s-delete">
                        Delete
                    </button>
                ` : ""}

                <button type="button" id="s-records">
                    Sale Records
                </button>

            </div>

        </form>
    `);

    function selectedCustomer() {

        const name = $("s-customer")
            .value.trim().toLowerCase();

        return customers.find(
            a => a.name.trim().toLowerCase() === name
        );
    }

    function showCustomer() {

        const a = selectedCustomer();

        $("s-city").value = a?.city || "";
        $("s-phone").value = a?.phone || "";

        $("s-balance").innerHTML =
            balance(a ? accountBalance(a.id) : 0);
    }

    function addItem(item = {}) {

        const tr = document.createElement("tr");

        const availableItems = [...db.items];

        if (item.itemId && !availableItems.some(
            i => i.id === item.itemId
        )) {
            availableItems.push({
                id: item.itemId,
                name: item.name || "Old Item",
                rate: item.rate
            });
        }

        tr.innerHTML = `

            <td>
                <select class="sale-item-name" required>
                    <option value="">Select Item</option>

                    ${availableItems.map(i => `
                        <option value="${esc(i.id)}"
                            ${i.id === item.itemId ?
                                "selected" : ""}>
                            ${esc(i.name)}
                        </option>
                    `).join("")}

                </select>
            </td>

            <td>
                <input class="sale-ton"
                    type="number"
                    min="0.001"
                    step="0.001"
                    required
                    value="${item.ton ?? ""}">
            </td>

            <td>
                <input class="sale-rate"
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value="${item.rate ?? ""}">
            </td>

            <td class="sale-amount amount">0</td>

            <td>
                <button type="button"
                    class="btn delete remove-sale-item">
                    X
                </button>
            </td>
        `;

        $("sale-items").appendChild(tr);

        const select = tr.querySelector(".sale-item-name");

        if (!item.itemId && db.items.length === 1) {
            select.value = db.items[0].id;

            tr.querySelector(".sale-rate").value =
                db.items[0].rate || "";
        }

        select.onchange = () => {

            const selected = db.items.find(
                i => i.id === select.value
            );

            tr.querySelector(".sale-rate").value =
                selected?.rate ?? "";

            calculate();
        };

        tr.querySelector(".remove-sale-item").onclick = () => {

            if ($("sale-items").children.length <= 1) {
                alert("At least one item is required");
                return;
            }

            tr.remove();
            calculate();
        };

        tr.addEventListener("input", calculate);

        calculate();
    }

    function readSale() {

        const items = Array.from(
            $("sale-items").querySelectorAll("tr")
        ).map(tr => {

            const select =
                tr.querySelector(".sale-item-name");

            return {
                itemId: select.value,
                name: select.selectedOptions[0]?.textContent.trim() || "",
                ton: num(tr.querySelector(".sale-ton").value),
                rate: num(tr.querySelector(".sale-rate").value)
            };
        });

        const rates = {};

        for (const key of Object.keys(taxNames)) {
            rates[key] = num($("s-rate-" + key).value);
        }

        return {
            ...s,
            id: id || s.id || "",
            transNo: num($("s-trans").value),
            date: $("s-date").value,
            customer: selectedCustomer()?.id || "",
            vehicle: $("s-vehicle").value.trim(),
            mine: $("s-mine").value,
            remarks: $("s-remarks").value.trim(),
            items,
            rates
        };
    }

    function calculate() {

        const data = readSale();
        const c = saleCalc(data);

        $("s-total-ton").value =
            Number(c.ton.toFixed(3));

        $("s-gross").textContent = money(c.gross);

        for (const key of Object.keys(taxNames)) {
            $("s-tax-" + key).textContent =
                money(c.taxes[key]);
        }

        $("s-saafi").innerHTML = balance(c.saafi);

        Array.from(
            $("sale-items").querySelectorAll("tr")
        ).forEach(tr => {

            const ton = num(
                tr.querySelector(".sale-ton").value
            );

            const rate = num(
                tr.querySelector(".sale-rate").value
            );

            tr.querySelector(".sale-amount").textContent =
                money(round(ton * rate));
        });
    }

    $("s-customer").oninput = showCustomer;
    $("s-customer").onchange = showCustomer;

    for (const key of Object.keys(taxNames)) {
        $("s-rate-" + key).oninput = calculate;
    }

    $("add-sale-item").onclick = () => addItem();

    $("s-refresh").onclick = () => {

        if (confirm("Discard unsaved changes?")) {
            saleForm(id);
        }
    };

    $("s-records").onclick = saleRecordsPage;

    if (old) {

        $("s-delete").onclick = () => {

            if (!confirm(
                "Delete this sale and reverse its ledger postings?"
            )) return;

            if (changeData(
                "Sale Deleted: " + s.transNo,
                () => {
                    db.sales = db.sales.filter(
                        x => x.id !== id
                    );
                }
            )) {
                saleRecordsPage();
            }
        };
    }

    $("sale-form").onsubmit = e => {

        e.preventDefault();

        const data = readSale();

        if (!data.customer) {
            alert("Select a valid customer account");
            return;
        }

        if (!data.date || !data.vehicle) {
            alert("Enter date and vehicle number");
            return;
        }

        if (!data.items.length ||
            data.items.some(i =>
                !i.itemId ||
                !Number.isFinite(i.ton) ||
                !Number.isFinite(i.rate) ||
                i.ton <= 0 ||
                i.rate < 0
            )
        ) {
            alert("Check item, ton and rate");
            return;
        }

        const c = saleCalc(data);

        if (!Number.isFinite(c.gross) ||
            !Number.isFinite(c.saafi)) {
            alert("Invalid sale calculation");
            return;
        }

        if (c.saafi < 0 && !confirm(
            "Saafi amount is negative. Save this sale?"
        )) return;

        data.id = id || uid();

        if (!old) {
            data.transNo = nextSaleNumber();
        }

        data.ton = c.ton;
        data.rate = data.items.length === 1
            ? data.items[0].rate
            : round(c.gross / c.ton);

        const saved = changeData(
            old
                ? "Sale Updated: " + data.transNo
                : "Sale Created: " + data.transNo,

            () => {

                if (old) {
                    db.sales = db.sales.map(
                        x => x.id === id ? data : x
                    );
                } else {
                    db.sales.push(data);
                }
            }
        );

        if (saved) {
            alert("Sale saved successfully");
            saleForm();
        }
    };

    if (s.items?.length) {
        s.items.forEach(addItem);
    } else if (old && s.ton) {
        addItem({
            itemId: db.items[0]?.id,
            ton: s.ton,
            rate: s.rate
        });
    } else {
        addItem();
    }

    showCustomer();
    calculate();
}

/* =====================================
   SALE RECORDS
===================================== */

function saleRecordsPage() {

    content("SALE RECORDS", `

        <div class="form-grid">

            <div>
                <label>From Date</label>
                <input id="sale-from" type="date">
            </div>

            <div>
                <label>To Date</label>
                <input id="sale-to" type="date">
            </div>

            <div>
                <label>Find Customer / Vehicle</label>
                <input id="sale-search"
                    placeholder="Search sale">
            </div>

        </div>

        <div class="actions">
            <button id="new-sale" class="save">
                New Sale
            </button>
        </div>

        <div id="sale-record-table"></div>
    `);

    function render() {

        const from = $("sale-from").value;
        const to = $("sale-to").value;

        const q = $("sale-search")
            .value.trim().toLowerCase();

        const list = db.sales.filter(s => {

            if (from && s.date < from) return false;
            if (to && s.date > to) return false;

            const text = (
                accountName(s.customer) + " " +
                (s.vehicle || "") + " " +
                (s.transNo || "")
            ).toLowerCase();

            return text.includes(q);

        }).sort((a, b) =>
            String(b.date).localeCompare(String(a.date)) ||
            num(b.transNo) - num(a.transNo)
        );

        let totalTon = 0;
        let totalGross = 0;
        let totalSaafi = 0;

        const rows = list.map(s => {

            const c = saleCalc(s);

            totalTon += c.ton;
            totalGross += c.gross;
            totalSaafi += c.saafi;

            return [
                esc(s.transNo),
                esc(s.date.split("-").reverse().join("/")),
                esc(accountName(s.customer)),
                esc(s.vehicle),
                esc(s.mine),
                Number(c.ton.toFixed(3)),
                money(c.gross),
                balance(c.saafi),

                `<button class="btn"
                    data-edit-sale="${esc(s.id)}">
                    Edit
                </button>`
            ];
        });

        $("sale-record-table").innerHTML = table(
            [
                "Trans ID",
                "Date",
                "Customer",
                "Vehicle",
                "Mine",
                "Ton",
                "Grand Total",
                "Saafi",
                "Action"
            ],
            rows,
            `<tr>
                <td colspan="5">TOTAL</td>
                <td>${Number(totalTon.toFixed(3))}</td>
                <td>${money(totalGross)}</td>
                <td>${balance(totalSaafi)}</td>
                <td></td>
            </tr>`
        );
    }

    $("sale-from").onchange = render;
    $("sale-to").onchange = render;
    $("sale-search").oninput = render;

    $("new-sale").onclick = () => saleForm();

    render();
}

/* REGISTER SALE MODULE */

pages.sale = () => saleForm();
pages["sale-records"] = saleRecordsPage;

document.addEventListener("click", e => {

    const button = e.target.closest("[data-edit-sale]");

    if (button) {
        saleForm(button.dataset.editSale);
    }
});

/* =====================================
   MKB ACCOUNTING
   DAILY CASH BOOK MODULE
===================================== */

function nextCashNumber() {
    return Math.max(
        0,
        ...db.cash.map(b => num(b.transNo))
    ) + 1;
}

function cashForm(id = "") {

    const old = db.cash.find(b => b.id === id);

    const book = old || {
        transNo: nextCashNumber(),
        date: today(),
        fund: "cash",
        remarks: "",
        rows: []
    };

    const funds = db.accounts.filter(
        a => ["Cash", "Bank"].includes(a.type)
    );

    content("DAILY CASH BOOK", `

        <form id="cash-form">

            <div class="form-grid">

                <div>
                    <label>Trans ID</label>
                    <input id="cb-trans"
                        value="${num(book.transNo)}"
                        readonly>
                </div>

                <div>
                    <label>Date</label>
                    <input id="cb-date"
                        type="date"
                        value="${esc(book.date)}"
                        required>
                </div>

                <div>
                    <label>Cash / Bank Account</label>

                    <select id="cb-fund" required>

                        ${funds.map(a => `
                            <option value="${esc(a.id)}"
                                ${a.id === book.fund ?
                                    "selected" : ""}>
                                ${esc(a.name)}
                            </option>
                        `).join("")}

                    </select>
                </div>

                <div>
                    <label>Previous Balance</label>

                    <div id="cb-opening"
                        style="padding:10px;
                        background:#eef2f6;
                        font-size:20px;
                        font-weight:bold">
                        0
                    </div>
                </div>

            </div>

            <datalist id="cash-accounts">

                ${db.accounts
                    .sort((a,b) =>
                        a.name.localeCompare(b.name))
                    .map(a => `
                        <option
                            value="${esc(a.name)}">
                        </option>
                    `).join("")}

            </datalist>

            <div class="table-wrap">

                <table id="cash-entry-table">

                    <thead>
                        <tr>
                            <th>Sr.</th>
                            <th>Account Name</th>
                            <th>Details</th>
                            <th>Banam</th>
                            <th>Jama</th>
                            <th>Action</th>
                        </tr>
                    </thead>

                    <tbody id="cash-rows"></tbody>

                    <tfoot>
                        <tr>
                            <td colspan="3">
                                TOTAL
                            </td>

                            <td id="cb-total-out"
                                class="negative amount">
                                0
                            </td>

                            <td id="cb-total-in"
                                class="positive amount">
                                0
                            </td>

                            <td></td>
                        </tr>
                    </tfoot>

                </table>

            </div>

            <button type="button"
                class="btn"
                id="add-cash-row">
                + Add Entry
            </button>

            <div class="form-grid"
                style="margin-top:20px">

                <div class="panel">
                    <label>Previous Balance</label>
                    <h2 id="cb-previous">0</h2>
                </div>

                <div class="panel">
                    <label>Total Banam</label>
                    <h2 id="cb-out"
                        class="negative">0</h2>
                </div>

                <div class="panel">
                    <label>Total Jama</label>
                    <h2 id="cb-in"
                        class="positive">0</h2>
                </div>

                <div class="panel">
                    <label>Closing Balance</label>
                    <h2 id="cb-closing">0</h2>
                </div>

                <div>
                    <label>Remarks</label>

                    <textarea id="cb-remarks"
                        >${esc(book.remarks)}</textarea>
                </div>

            </div>

            <div class="actions">

                <button type="submit"
                    class="save">
                    ${old ? "Update Cash Book" :
                        "Final Save"}
                </button>

                <button type="button"
                    id="cb-refresh">
                    Refresh
                </button>

                ${old ? `
                    <button type="button"
                        class="delete"
                        id="cb-delete">
                        Delete
                    </button>
                ` : ""}

                <button type="button"
                    id="cb-records">
                    Cash Book Records
                </button>

            </div>

        </form>
    `);

    /* ACCOUNT SEARCH */

    function findAccount(name) {

        return db.accounts.find(a =>
            a.name.trim().toLowerCase() ===
            name.trim().toLowerCase()
        );
    }

    /* PREVIOUS BALANCE */

    function previousBalance() {

        const fund = $("cb-fund").value;
        const date = $("cb-date").value;

        let total = num(
            getAccount(fund)?.opening
        );

        for (const p of postings()) {

            if (p.account !== fund) continue;
            if (p.source === id) continue;
            if (p.date > date) continue;

            total += p.debit - p.credit;
        }

        return round(total);
    }

    /* ADD ENTRY ROW */

    function addRow(row = {}) {

        const tr = document.createElement("tr");

        tr.innerHTML = `

            <td class="cash-sr"></td>

            <td>
                <input class="cash-account"
                    list="cash-accounts"
                    autocomplete="off"
                    placeholder="Account Name"
                    value="${esc(
                        accountName(row.account)
                    )}"
                    style="min-width:150px">
            </td>

            <td>
                <input class="cash-details"
                    placeholder="Details"
                    value="${esc(row.details)}"
                    style="min-width:140px">
            </td>

            <td>
                <input class="cash-out"
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0"
                    value="${row.out || ""}"
                    style="min-width:90px">
            </td>

            <td>
                <input class="cash-in"
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0"
                    value="${row.in || ""}"
                    style="min-width:90px">
            </td>

            <td>
                <button type="button"
                    class="btn delete cash-remove">
                    X
                </button>
            </td>
        `;

        $("cash-rows").appendChild(tr);

        const out = tr.querySelector(".cash-out");
        const incoming = tr.querySelector(".cash-in");

        out.oninput = () => {

            if (num(out.value) > 0) {
                incoming.value = "";
            }

            calculateCash();
        };

        incoming.oninput = () => {

            if (num(incoming.value) > 0) {
                out.value = "";
            }

            calculateCash();
        };

        tr.querySelector(".cash-remove").onclick = () => {

            if ($("cash-rows").children.length === 1) {

                tr.querySelectorAll("input")
                    .forEach(input => input.value = "");

            } else {
                tr.remove();
            }

            calculateCash();
        };

        /* ENTER KEY NAVIGATION */

        const inputs = Array.from(
            tr.querySelectorAll("input")
        );

        inputs.forEach((input, index) => {

            input.addEventListener("keydown", e => {

                if (e.key !== "Enter") return;

                e.preventDefault();

                if (index < inputs.length - 1) {

                    inputs[index + 1].focus();

                } else {

                    const next = tr.nextElementSibling;

                    if (next) {

                        next.querySelector("input").focus();

                    } else {

                        addRow();

                        $("cash-rows")
                            .lastElementChild
                            .querySelector("input")
                            .focus();
                    }
                }
            });
        });

        calculateCash();
    }

    /* READ CASH ENTRIES */

    function readRows() {

        return Array.from(
            $("cash-rows").querySelectorAll("tr")
        ).map(tr => {

            const name = tr
                .querySelector(".cash-account")
                .value.trim();

            const details = tr
                .querySelector(".cash-details")
                .value.trim();

            const out = num(
                tr.querySelector(".cash-out").value
            );

            const incoming = num(
                tr.querySelector(".cash-in").value
            );

            return {
                name,
                account: findAccount(name)?.id || "",
                details,
                out,
                in: incoming
            };

        }).filter(row =>
            row.name ||
            row.details ||
            row.out ||
            row.in
        );
    }

    /* AUTOMATIC TOTALS */

    function calculateCash() {

        const rows = readRows();

        const totalOut = round(
            rows.reduce((sum, r) =>
                sum + r.out, 0)
        );

        const totalIn = round(
            rows.reduce((sum, r) =>
                sum + r.in, 0)
        );

        const previous = previousBalance();

        const closing = round(
            previous + totalIn - totalOut
        );

        $("cb-opening").innerHTML =
            balance(previous);

        $("cb-previous").innerHTML =
            balance(previous);

        $("cb-total-out").textContent =
            money(totalOut);

        $("cb-total-in").textContent =
            money(totalIn);

        $("cb-out").textContent =
            money(totalOut);

        $("cb-in").textContent =
            money(totalIn);

        $("cb-closing").innerHTML =
            balance(closing);

        Array.from(
            $("cash-rows").children
        ).forEach((tr, i) => {

            tr.querySelector(".cash-sr")
                .textContent = i + 1;
        });
    }

    $("add-cash-row").onclick = () => {

        addRow();

        $("cash-rows")
            .lastElementChild
            .querySelector("input")
            .focus();
    };

    $("cb-date").onchange = calculateCash;
    $("cb-fund").onchange = calculateCash;

    $("cb-records").onclick = cashRecordsPage;

    $("cb-refresh").onclick = () => {

        if (confirm("Discard unsaved entries?")) {
            cashForm(id);
        }
    };

    /* DELETE CASH BOOK */

    if (old) {

        $("cb-delete").onclick = () => {

            if (!confirm(
                "Delete this cash book and reverse all its account postings?"
            )) return;

            if (changeData(
                "Cash Book Deleted: " + book.transNo,
                () => {

                    db.cash = db.cash.filter(
                        b => b.id !== id
                    );
                }
            )) {

                cashRecordsPage();
            }
        };
    }

    /* FINAL SAVE */

    $("cash-form").onsubmit = e => {

        e.preventDefault();

        const date = $("cb-date").value;
        const fund = $("cb-fund").value;

        const rows = readRows();

        if (!date || !fund ||
            !funds.some(a => a.id === fund)) {

            alert("Select date and cash/bank account");
            return;
        }

        if (!rows.length) {

            alert("Enter at least one transaction");
            return;
        }

        for (let i = 0; i < rows.length; i++) {

            const r = rows[i];

            if (!r.account) {

                alert(
                    "Select valid account in row " +
                    (i + 1)
                );

                return;
            }

            if (r.account === fund) {

                alert(
                    "Cash/Bank account cannot be the same as the entry account in row " +
                    (i + 1)
                );

                return;
            }

            if (
                !Number.isFinite(r.out) ||
                !Number.isFinite(r.in) ||
                r.out < 0 ||
                r.in < 0 ||
                (r.out > 0 && r.in > 0) ||
                (r.out === 0 && r.in === 0)
            ) {

                alert(
                    "Check Banam or Jama amount in row " +
                    (i + 1)
                );

                return;
            }
        }

        const totalOut = round(
            rows.reduce((sum, r) =>
                sum + r.out, 0)
        );

        const totalIn = round(
            rows.reduce((sum, r) =>
                sum + r.in, 0)
        );

        const closing = round(
            previousBalance() +
            totalIn - totalOut
        );

        if (closing < 0 && !confirm(
            "Closing balance is negative. Continue?"
        )) return;

        const data = {
            ...book,
            id: id || uid(),

            transNo: old
                ? book.transNo
                : nextCashNumber(),

            date,
            fund,

            remarks: $("cb-remarks")
                .value.trim(),

            rows: rows.map(r => ({
                account: r.account,
                details: r.details,
                out: round(r.out),
                in: round(r.in)
            }))
        };

        const saved = changeData(

            old
                ? "Cash Book Updated: " + data.transNo
                : "Cash Book Created: " + data.transNo,

            () => {

                if (old) {

                    db.cash = db.cash.map(
                        b => b.id === id ? data : b
                    );

                } else {

                    db.cash.push(data);
                }
            }
        );

        if (saved) {

            alert("Cash Book saved successfully");

            cashForm();
        }
    };

    if (book.rows?.length) {

        book.rows.forEach(addRow);

    } else {

        addRow();
    }

    calculateCash();
}

/* =====================================
   CASH BOOK RECORDS
===================================== */

function cashRecordsPage() {

    content("CASH BOOK RECORDS", `

        <div class="form-grid">

            <div>
                <label>From Date</label>
                <input id="cash-from"
                    type="date">
            </div>

            <div>
                <label>To Date</label>
                <input id="cash-to"
                    type="date">
            </div>

            <div>
                <label>Cash / Bank Account</label>

                <select id="cash-filter">

                    <option value="">
                        All Accounts
                    </option>

                    ${db.accounts.filter(a =>
                        ["Cash","Bank"].includes(a.type)
                    ).map(a => `
                        <option value="${esc(a.id)}">
                            ${esc(a.name)}
                        </option>
                    `).join("")}

                </select>
            </div>

            <div>
                <label>Find Entry</label>

                <input id="cash-search"
                    placeholder="Account or details">
            </div>

        </div>

        <div class="actions">

            <button class="save"
                id="new-cash-book">
                New Cash Book
            </button>

        </div>

        <div id="cash-record-table"></div>
    `);

    function render() {

        const from = $("cash-from").value;
        const to = $("cash-to").value;
        const fund = $("cash-filter").value;

        const q = $("cash-search")
            .value.trim().toLowerCase();

        const list = db.cash.filter(b => {

            if (from && b.date < from) return false;
            if (to && b.date > to) return false;
            if (fund && b.fund !== fund) return false;

            const text = [
                b.transNo,
                accountName(b.fund),
                b.remarks,

                ...b.rows.map(r =>
                    accountName(r.account) +
                    " " + (r.details || "")
                )

            ].join(" ").toLowerCase();

            return text.includes(q);

        }).sort((a,b) =>

            String(b.date).localeCompare(
                String(a.date)
            ) ||

            num(b.transNo) - num(a.transNo)
        );

        let totalOut = 0;
        let totalIn = 0;

        const rows = list.map(b => {

            const out = round(
                b.rows.reduce(
                    (sum,r) => sum + num(r.out), 0
                )
            );

            const incoming = round(
                b.rows.reduce(
                    (sum,r) => sum + num(r.in), 0
                )
            );

            totalOut += out;
            totalIn += incoming;

            return [

                esc(b.transNo),

                esc(
                    b.date.split("-")
                        .reverse().join("/")
                ),

                esc(accountName(b.fund)),

                b.rows.length,

                `<span class="negative">
                    ${money(out)}
                </span>`,

                `<span class="positive">
                    ${money(incoming)}
                </span>`,

                balance(incoming - out),

                `<button class="btn"
                    data-edit-cash="${esc(b.id)}">
                    Edit
                </button>`
            ];
        });

        $("cash-record-table").innerHTML = table(

            [
                "Trans ID",
                "Date",
                "Cash / Bank",
                "Entries",
                "Banam",
                "Jama",
                "Net Movement",
                "Action"
            ],

            rows,

            `<tr>

                <td colspan="4">TOTAL</td>

                <td class="negative">
                    ${money(totalOut)}
                </td>

                <td class="positive">
                    ${money(totalIn)}
                </td>

                <td>
                    ${balance(totalIn - totalOut)}
                </td>

                <td></td>

            </tr>`
        );
    }

    $("cash-from").onchange = render;
    $("cash-to").onchange = render;
    $("cash-filter").onchange = render;
    $("cash-search").oninput = render;

    $("new-cash-book").onclick = () => cashForm();

    render();
}

/* REGISTER CASH BOOK MODULE */

pages.cashbook = () => cashForm();

pages["cash-records"] = cashRecordsPage;

document.addEventListener("click", e => {

    const button = e.target.closest(
        "[data-edit-cash]"
    );

    if (button) {

        cashForm(button.dataset.editCash);
    }
});

/* =====================================
   MKB ACCOUNTING
   LEDGER & CUSTOMER BALANCE REPORTS
===================================== */

function reportDate(date) {
    if (!date) return "";
    return date.split("-").reverse().join("/")
        .replace(/\/20(\d\d)$/, "/$1");
}

/* REPORT HEADER */

function reportHeader(title, subtitle = "") {

    return `
        <div style="text-align:center;margin-bottom:18px">

            <img src="logo.png"
                style="width:65px;height:65px;
                object-fit:contain">

            <h2 style="margin:8px 0;color:#10243e">
                MANZOOR KHAN AND BROTHER'S
            </h2>

            <h3 style="margin:8px 0;color:#10243e">
                ${esc(title)}
            </h3>

            <p style="margin:6px 0">
                ${esc(subtitle)}
            </p>

        </div>
    `;
}

/* REPORT DISPLAY */

function showReport(html) {

    $("report-result").innerHTML = html;
    $("print-area").innerHTML = html;
}

/* PDF PRINT */

function printCurrentReport(landscape = false) {

    if (!$("report-result")?.innerHTML.trim()) {
        alert("Generate report first");
        return;
    }

    let style = $("mkb-print-style");

    if (!style) {

        style = document.createElement("style");
        style.id = "mkb-print-style";
        document.head.appendChild(style);
    }

    style.textContent = `
        @page {
            size: A4 ${landscape ?
                "landscape" : "portrait"};
            margin: 8mm;
        }

        @media print {

            #print-area table {
                width: 100%;
                min-width: 0 !important;
                font-size: ${landscape ? "10pt" : "11pt"};
                border-collapse: collapse;
            }

            #print-area th,
            #print-area td {
                padding: 5px;
                border: 0.5px solid #64748b;
            }

            #print-area .table-wrap {
                overflow: visible !important;
            }

            #print-area .positive {
                color: #15803d !important;
            }

            #print-area .negative {
                color: #dc2626 !important;
            }

            #print-area {
                print-color-adjust: exact;
                -webkit-print-color-adjust: exact;
            }
        }
    `;

    window.print();
}

/* =====================================
   ACCOUNT LEDGER
===================================== */

function ledgerPage(accountId = "") {

    content("ACCOUNT LEDGER", `

        <div class="form-grid">

            <div>
                <label>Account Name</label>

                <input id="ledger-account"
                    list="ledger-accounts"
                    autocomplete="off"
                    placeholder="Search account"
                    value="${esc(accountName(accountId))}">

                <datalist id="ledger-accounts">

                    ${[...db.accounts]
                        .sort((a,b) =>
                            a.name.localeCompare(b.name))
                        .map(a => `
                            <option
                                value="${esc(a.name)}">
                            </option>
                        `).join("")}

                </datalist>
            </div>

            <div>
                <label>From Date</label>
                <input id="ledger-from"
                    type="date">
            </div>

            <div>
                <label>To Date</label>
                <input id="ledger-to"
                    type="date"
                    value="${today()}">
            </div>

        </div>

        <div class="actions">

            <button class="save"
                id="generate-ledger">
                Generate Report
            </button>

            <button id="print-ledger">
                PDF / Print
            </button>

        </div>

        <div id="report-result"></div>
    `);

    function generate() {

        const name = $("ledger-account")
            .value.trim().toLowerCase();

        const account = db.accounts.find(a =>
            a.name.trim().toLowerCase() === name
        );

        if (!account) {
            alert("Select valid account");
            return;
        }

        const from = $("ledger-from").value;
        const to = $("ledger-to").value;

        if (from && to && from > to) {
            alert("Check date range");
            return;
        }

        const entries = postings().filter(
            p => p.account === account.id
        );

        let opening = num(account.opening);

        for (const p of entries) {

            if (from && p.date < from) {

                opening += p.debit - p.credit;
            }
        }

        opening = round(opening);

        let running = opening;
        let totalDebit = 0;
        let totalCredit = 0;

        const rows = [[

            "",
            "Opening Balance",
            "",
            "",
            balance(opening)
        ]];

        for (const p of entries) {

            if (from && p.date < from) continue;
            if (to && p.date > to) continue;

            totalDebit += p.debit;
            totalCredit += p.credit;

            running = round(
                running + p.debit - p.credit
            );

            rows.push([

                esc(reportDate(p.date)),

                esc(p.details),

                `<div class="amount">
                    ${p.debit ? money(p.debit) : ""}
                </div>`,

                `<div class="amount">
                    ${p.credit ? money(p.credit) : ""}
                </div>`,

                `<div class="amount">
                    ${balance(running)}
                </div>`
            ]);
        }

        const html = `

            ${reportHeader(
                "ACCOUNT LEDGER",
                (from ? reportDate(from) : "Beginning") +
                " TO " +
                (to ? reportDate(to) : "All Dates")
            )}

            <div class="panel">

                <strong>Account:</strong>
                ${esc(account.name)}

                <br>

                <strong>City:</strong>
                ${esc(account.city || "-")}

                <br>

                <strong>Phone:</strong>
                ${esc(account.phone || "-")}

            </div>

            ${table(

                [
                    "Date",
                    "Details",
                    "Banam",
                    "Jama",
                    "Balance"
                ],

                rows,

                `<tr>

                    <td colspan="2">
                        TOTAL
                    </td>

                    <td class="amount">
                        ${money(totalDebit)}
                    </td>

                    <td class="amount">
                        ${money(totalCredit)}
                    </td>

                    <td class="amount">
                        ${balance(running)}
                    </td>

                </tr>`
            )}

            <div style="text-align:right;
                font-size:17px;margin-top:18px">

                <strong>Closing Balance:</strong>

                ${balance(running)}

            </div>
        `;

        showReport(html);
    }

    $("generate-ledger").onclick = generate;

    $("print-ledger").onclick =
        () => printCurrentReport(false);

    if (accountId) generate();
}

/* =====================================
   CUSTOMER BALANCE REPORT
===================================== */

function customerBalancePage() {

    content("CUSTOMER BALANCE REPORT", `

        <div class="form-grid">

            <div>
                <label>Closing Date</label>

                <input id="balance-date"
                    type="date"
                    value="${today()}">
            </div>

            <div>
                <label>Account Type</label>

                <select id="balance-type">

                    <option value="Customer">
                        Customers
                    </option>

                    <option value="">
                        All Accounts
                    </option>

                    ${accountTypes
                        .filter(t => t !== "Customer")
                        .map(t => `
                            <option value="${esc(t)}">
                                ${esc(t)}
                            </option>
                        `).join("")}

                </select>
            </div>

            <div>
                <label>Balance Type</label>

                <select id="balance-side">

                    <option value="all">
                        All Balances
                    </option>

                    <option value="debit">
                        Banam / Receivable
                    </option>

                    <option value="credit">
                        Jama / Credit Balance
                    </option>

                    <option value="nonzero">
                        Non-Zero Balances
                    </option>

                </select>
            </div>

            <div>
                <label>Find Account</label>

                <input id="balance-search"
                    placeholder="Account name or city">
            </div>

        </div>

        <div class="actions">

            <button class="save"
                id="generate-balances">
                Generate Report
            </button>

            <button id="print-balances">
                PDF / Print
            </button>

        </div>

        <div id="report-result"></div>
    `);

    function generate() {

        const date = $("balance-date").value;
        const type = $("balance-type").value;
        const side = $("balance-side").value;

        const q = $("balance-search")
            .value.trim().toLowerCase();

        if (!date) {
            alert("Select closing date");
            return;
        }

        const list = db.accounts

            .filter(a =>
                !type || a.type === type
            )

            .filter(a =>

                (
                    a.name + " " +
                    (a.city || "")
                ).toLowerCase().includes(q)
            )

            .map(a => ({

                ...a,

                currentBalance:
                    accountBalance(a.id, date)
            }))

            .filter(a => {

                const b = a.currentBalance;

                if (side === "debit") return b > 0;
                if (side === "credit") return b < 0;
                if (side === "nonzero") return b !== 0;

                return true;
            })

            .sort((a,b) =>
                a.name.localeCompare(b.name)
            );

        let totalDebit = 0;
        let totalCredit = 0;

        const rows = list.map((a,i) => {

            const b = a.currentBalance;

            const debit = Math.max(0, b);
            const credit = Math.max(0, -b);

            totalDebit += debit;
            totalCredit += credit;

            return [

                i + 1,

                esc(a.name),

                esc(a.city || ""),

                `<div class="amount positive">
                    ${debit ? money(debit) : ""}
                </div>`,

                `<div class="amount negative">
                    ${credit ? money(credit) : ""}
                </div>`,

                `<div class="amount">
                    ${balance(b)}
                </div>`
            ];
        });

        const html = `

            ${reportHeader(
                type
                    ? type.toUpperCase() + " BALANCE REPORT"
                    : "ALL ACCOUNTS BALANCE REPORT",

                "AS ON " + reportDate(date)
            )}

            ${table(

                [
                    "Sr.",
                    "Account Name",
                    "City",
                    "Banam",
                    "Jama",
                    "Balance"
                ],

                rows,

                `<tr>

                    <td colspan="3">
                        TOTAL
                    </td>

                    <td class="amount positive">
                        ${money(totalDebit)}
                    </td>

                    <td class="amount negative">
                        ${money(totalCredit)}
                    </td>

                    <td class="amount">
                        ${balance(
                            totalDebit - totalCredit
                        )}
                    </td>

                </tr>`
            )}

            <div class="form-grid"
                style="margin-top:20px">

                <div class="panel">

                    <strong>Total Banam</strong>

                    <h3 class="positive">
                        ${money(totalDebit)}
                    </h3>

                </div>

                <div class="panel">

                    <strong>Total Jama</strong>

                    <h3 class="negative">
                        ${money(totalCredit)}
                    </h3>

                </div>

                <div class="panel">

                    <strong>Net Balance</strong>

                    <h3>
                        ${balance(
                            totalDebit - totalCredit
                        )}
                    </h3>

                </div>

            </div>
        `;

        showReport(html);
    }

    $("generate-balances").onclick = generate;

    $("print-balances").onclick =
        () => printCurrentReport(false);

    $("balance-search").oninput = generate;

    $("balance-type").onchange = generate;
    $("balance-side").onchange = generate;
    $("balance-date").onchange = generate;

    generate();
}

/* =====================================
   REPORTS MENU
===================================== */

function reportsPage() {

    const reports = [

        ["ledger", "Account Ledger"],

        ["customer-balance", "Customer Balance"],

        ["cash-report", "Cash Book Report"],

        ["sale-report", "Sale Report"],

        ["royalty", "Royalty Report"],

        ["fbr", "FBR Tax Report"],

        ["baloch", "Balouch Tax Report"],

        ["jamadari", "Jamadari Report"],

        ["saafi", "Saafi Report"],

        ["profit-loss", "Profit & Loss"],

        ["balance-sheet", "Balance Sheet"]
    ];

    content("REPORTS", `

        <div class="form-grid">

            ${reports.map(([page,name]) => `

                <button class="btn"
                    style="min-height:65px"
                    data-page="${esc(page)}">

                    ${esc(name)}

                </button>

            `).join("")}

        </div>
    `);
}

/* REGISTER REPORT MODULES */

pages.ledger = () => ledgerPage();

pages["customer-balance"] =
    customerBalancePage;

pages.reports = reportsPage;

/* =====================================
   MKB ACCOUNTING
   SALE & TAX REPORTS
===================================== */

function saleReportPage(kind = "sale-report") {

    const titles = {
        "sale-report": "SALE REPORT",
        royalty: "ROYALTY REPORT",
        fbr: "FBR TAX REPORT",
        baloch: "BALOUCH TAX REPORT",
        jamadari: "JAMADARI REPORT",
        saafi: "SAAFI SALE REPORT"
    };

    const title = titles[kind];
    const fullSale = kind === "sale-report";

    content(title, `

        <div class="form-grid">

            <div>
                <label>From Date</label>
                <input id="sr-from" type="date">
            </div>

            <div>
                <label>To Date</label>
                <input id="sr-to" type="date"
                    value="${today()}">
            </div>

            <div>
                <label>Customer Name</label>

                <select id="sr-customer">

                    <option value="">
                        All Customers
                    </option>

                    ${db.accounts
                        .filter(a => a.type === "Customer")
                        .sort((a,b) =>
                            a.name.localeCompare(b.name))
                        .map(a => `

                            <option value="${esc(a.id)}">
                                ${esc(a.name)}
                            </option>

                        `).join("")}

                </select>
            </div>

            ${fullSale ? `

                <div>
                    <label>Mine Number</label>

                    <select id="sr-mine">

                        <option value="">
                            All Mines
                        </option>

                        <option value="1">1</option>
                        <option value="2">2</option>
                        <option value="1+2">1+2</option>

                    </select>
                </div>

            ` : ""}

            <div>
                <label>Find Vehicle / Customer</label>

                <input id="sr-search"
                    placeholder="Search">
            </div>

        </div>

        <div class="actions">

            <button class="save"
                id="generate-sale-report">
                Generate Report
            </button>

            <button id="print-sale-report">
                PDF / Print
            </button>

            <button id="export-sale-report">
                Excel Export
            </button>

        </div>

        <div id="report-result"></div>
    `);

    let exportHeaders = [];
    let exportRows = [];

    function generate() {

        const from = $("sr-from").value;
        const to = $("sr-to").value;

        const customer = $("sr-customer").value;

        const mine = fullSale
            ? $("sr-mine").value : "";

        const q = $("sr-search")
            .value.trim().toLowerCase();

        if (from && to && from > to) {

            alert("Check date range");
            return false;
        }

        const list = db.sales.filter(s => {

            if (from && s.date < from) return false;
            if (to && s.date > to) return false;

            if (customer &&
                s.customer !== customer) return false;

            if (mine &&
                String(s.mine) !== mine) return false;

            const text = [

                accountName(s.customer),
                s.vehicle,
                s.transNo

            ].join(" ").toLowerCase();

            return text.includes(q);

        }).sort((a,b) =>

            String(a.date).localeCompare(
                String(b.date)
            ) ||

            num(a.transNo) - num(b.transNo)
        );

        const totals = {

            ton: 0,
            gross: 0,
            royalty: 0,
            fbr: 0,
            baloch: 0,
            jamadari: 0,
            totalTax: 0,
            saafi: 0
        };

        const rows = [];
        const rawRows = [];

        let headers = [];

        /* FULL SALE REPORT */

        if (fullSale) {

            headers = [

                "Date",
                "Customer",
                "V.No",
                "Mine",
                "Ton",
                "Rate",
                "Grand Total",
                "Royalty",
                "FBR",
                "Balouch",
                "Jamadari",
                "Saafi"
            ];

        } else if (kind === "saafi") {

            headers = [

                "Date",
                "Customer",
                "V.No",
                "Ton",
                "Grand Total",
                "Total Tax",
                "Saafi"
            ];

        } else {

            headers = [

                "Date",
                "Customer",
                "V.No",
                "Ton",
                "Tax Rate",
                "Tax Amount"
            ];
        }

        for (const s of list) {

            const c = saleCalc(s);

            const rate = c.ton
                ? round(c.gross / c.ton)
                : 0;

            totals.ton += c.ton;
            totals.gross += c.gross;
            totals.saafi += c.saafi;
            totals.totalTax += c.totalTax;

            for (const key of Object.keys(taxNames)) {

                totals[key] += c.taxes[key];
            }

            const ton = Number(c.ton.toFixed(3));

            if (fullSale) {

                rows.push([

                    esc(reportDate(s.date)),

                    esc(accountName(s.customer)),

                    esc(s.vehicle),

                    esc(s.mine),

                    ton,

                    money(rate),

                    money(c.gross),

                    money(c.taxes.royalty),

                    money(c.taxes.fbr),

                    money(c.taxes.baloch),

                    money(c.taxes.jamadari),

                    balance(c.saafi)
                ]);

                rawRows.push([

                    reportDate(s.date),
                    accountName(s.customer),
                    s.vehicle,
                    s.mine,
                    ton,
                    rate,
                    c.gross,
                    c.taxes.royalty,
                    c.taxes.fbr,
                    c.taxes.baloch,
                    c.taxes.jamadari,
                    c.saafi
                ]);

            } else if (kind === "saafi") {

                rows.push([

                    esc(reportDate(s.date)),

                    esc(accountName(s.customer)),

                    esc(s.vehicle),

                    ton,

                    money(c.gross),

                    money(c.totalTax),

                    balance(c.saafi)
                ]);

                rawRows.push([

                    reportDate(s.date),
                    accountName(s.customer),
                    s.vehicle,
                    ton,
                    c.gross,
                    c.totalTax,
                    c.saafi
                ]);

            } else {

                const taxRate = num(
                    s.rates?.[kind]
                );

                rows.push([

                    esc(reportDate(s.date)),

                    esc(accountName(s.customer)),

                    esc(s.vehicle),

                    ton,

                    taxRate.toLocaleString("en-PK", {
                        maximumFractionDigits: 2
                    }),

                    money(c.taxes[kind])
                ]);

                rawRows.push([

                    reportDate(s.date),
                    accountName(s.customer),
                    s.vehicle,
                    ton,
                    taxRate,
                    c.taxes[kind]
                ]);
            }
        }

        for (const key of Object.keys(totals)) {

            totals[key] = round(totals[key]);
        }

        let footer = "";
        let rawTotal = [];

        if (fullSale) {

            footer = `

                <tr>

                    <td colspan="4">
                        TOTAL
                    </td>

                    <td>
                        ${totals.ton}
                    </td>

                    <td></td>

                    <td>
                        ${money(totals.gross)}
                    </td>

                    <td>
                        ${money(totals.royalty)}
                    </td>

                    <td>
                        ${money(totals.fbr)}
                    </td>

                    <td>
                        ${money(totals.baloch)}
                    </td>

                    <td>
                        ${money(totals.jamadari)}
                    </td>

                    <td>
                        ${balance(totals.saafi)}
                    </td>

                </tr>
            `;

            rawTotal = [

                "TOTAL", "", "", "",
                totals.ton, "",
                totals.gross,
                totals.royalty,
                totals.fbr,
                totals.baloch,
                totals.jamadari,
                totals.saafi
            ];

        } else if (kind === "saafi") {

            footer = `

                <tr>

                    <td colspan="3">
                        TOTAL
                    </td>

                    <td>
                        ${totals.ton}
                    </td>

                    <td>
                        ${money(totals.gross)}
                    </td>

                    <td>
                        ${money(totals.totalTax)}
                    </td>

                    <td>
                        ${balance(totals.saafi)}
                    </td>

                </tr>
            `;

            rawTotal = [

                "TOTAL", "", "",
                totals.ton,
                totals.gross,
                totals.totalTax,
                totals.saafi
            ];

        } else {

            footer = `

                <tr>

                    <td colspan="3">
                        TOTAL
                    </td>

                    <td>
                        ${totals.ton}
                    </td>

                    <td></td>

                    <td>
                        ${money(totals[kind])}
                    </td>

                </tr>
            `;

            rawTotal = [

                "TOTAL", "", "",
                totals.ton, "",
                totals[kind]
            ];
        }

        const period =

            (from ? reportDate(from) : "Beginning") +

            " TO " +

            (to ? reportDate(to) : "All Dates");

        const html = `

            ${reportHeader(title, period)}

            ${customer ? `

                <p>
                    <strong>Customer:</strong>
                    ${esc(accountName(customer))}
                </p>

            ` : ""}

            ${fullSale && mine ? `

                <p>
                    <strong>Mine:</strong>
                    ${esc(mine)}
                </p>

            ` : ""}

            ${table(headers, rows, footer)}

            <div style="margin-top:15px">

                <strong>Total Entries:</strong>
                ${list.length}

                &nbsp;&nbsp;

                <strong>Total Ton:</strong>
                ${totals.ton}

            </div>

            ${!list.length ? `

                <p style="text-align:center">
                    No records found
                </p>

            ` : ""}
        `;

        exportHeaders = headers;
        exportRows = [...rawRows, rawTotal];

        showReport(html);

        return true;
    }

    $("generate-sale-report").onclick = generate;

    $("print-sale-report").onclick = () => {

        if (generate()) {

            printCurrentReport(fullSale);
        }
    };

    $("export-sale-report").onclick = () => {

        if (!generate()) return;

        downloadCSV(

            kind + "-" + today() + ".csv",

            exportHeaders,

            exportRows
        );
    };

    $("sr-from").onchange = generate;
    $("sr-to").onchange = generate;
    $("sr-customer").onchange = generate;
    $("sr-search").oninput = generate;

    if (fullSale) {

        $("sr-mine").onchange = generate;
    }

    generate();
}

/* =====================================
   EXCEL COMPATIBLE CSV EXPORT
===================================== */

function downloadCSV(filename, headers, rows) {

    function csvCell(value) {

        let text = String(value ?? "");

        /* Protect spreadsheet text fields */

        if (
            typeof value !== "number" &&
            /^[\s]*[=+\-@\t\r]/.test(text)
        ) {

            text = "'" + text;
        }

        return '"' +
            text.replace(/"/g, '""') +
            '"';
    }

    const csv = [

        headers,

        ...rows

    ].map(row =>

        row.map(csvCell).join(",")

    ).join("\r\n");

    const blob = new Blob(

        ["\uFEFF", csv],

        {type: "text/csv;charset=utf-8;"}
    );

    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");

    link.href = url;
    link.download = filename;

    document.body.appendChild(link);

    link.click();
    link.remove();

    setTimeout(() => {

        URL.revokeObjectURL(url);

    }, 1000);
}

/* =====================================
   REGISTER SALE & TAX REPORTS
===================================== */

pages["sale-report"] =
    () => saleReportPage("sale-report");

pages.royalty =
    () => saleReportPage("royalty");

pages.fbr =
    () => saleReportPage("fbr");

pages.baloch =
    () => saleReportPage("baloch");

pages.jamadari =
    () => saleReportPage("jamadari");

pages.saafi =
    () => saleReportPage("saafi");

/* =====================================
   MKB ACCOUNTING
   CASH BOOK & FINANCIAL REPORTS
===================================== */

/* CASH BOOK REPORT */

function cashReportPage() {

    content("CASH BOOK REPORT", `

        <div class="form-grid">

            <div>
                <label>From Date</label>
                <input id="cr-from" type="date"
                    value="${today()}">
            </div>

            <div>
                <label>To Date</label>
                <input id="cr-to" type="date"
                    value="${today()}">
            </div>

            <div>
                <label>Cash / Bank Account</label>

                <select id="cr-fund">

                    ${db.accounts.filter(a =>
                        ["Cash","Bank"].includes(a.type)
                    ).map(a => `
                        <option value="${esc(a.id)}">
                            ${esc(a.name)}
                        </option>
                    `).join("")}

                </select>
            </div>

        </div>

        <div class="actions">

            <button class="save" id="cr-generate">
                Generate Report
            </button>

            <button id="cr-print">
                PDF / Print
            </button>

            <button id="cr-export">
                Excel Export
            </button>

        </div>

        <div id="report-result"></div>
    `);

    let exportRows = [];

    const headers = [
        "Date",
        "Account Name",
        "Details",
        "Banam",
        "Jama",
        "Balance"
    ];

    function generate() {

        const from = $("cr-from").value;
        const to = $("cr-to").value;
        const fund = $("cr-fund").value;

        if (!getAccount(fund)) {
            alert("Select cash or bank account");
            return false;
        }

        if (from && to && from > to) {
            alert("Check date range");
            return false;
        }

        const entries = [];

        for (const b of db.cash) {

            for (const r of b.rows) {

                if (b.fund === fund) {

                    entries.push({
                        date: b.date,
                        account: r.account,
                        details: r.details,
                        out: num(r.out),
                        in: num(r.in),
                        transNo: b.transNo
                    });

                } else if (r.account === fund) {

                    entries.push({
                        date: b.date,
                        account: b.fund,
                        details: r.details,
                        out: num(r.in),
                        in: num(r.out),
                        transNo: b.transNo
                    });
                }
            }
        }

        entries.sort((a,b) =>

            a.date.localeCompare(b.date) ||
            num(a.transNo) - num(b.transNo)
        );

        let opening = num(
            getAccount(fund).opening
        );

        for (const e of entries) {

            if (from && e.date < from) {

                opening += e.in - e.out;
            }
        }

        opening = round(opening);

        let running = opening;
        let totalOut = 0;
        let totalIn = 0;

        const rows = [[

            "",
            "Previous Balance",
            "",
            "",
            "",
            balance(opening)
        ]];

        exportRows = [[

            "",
            "Previous Balance",
            "",
            "",
            "",
            opening
        ]];

        for (const e of entries) {

            if (from && e.date < from) continue;
            if (to && e.date > to) continue;

            totalOut += e.out;
            totalIn += e.in;

            running = round(
                running + e.in - e.out
            );

            rows.push([

                esc(reportDate(e.date)),

                esc(accountName(e.account)),

                esc(e.details),

                `<div class="amount negative">
                    ${e.out ? money(e.out) : ""}
                </div>`,

                `<div class="amount positive">
                    ${e.in ? money(e.in) : ""}
                </div>`,

                `<div class="amount">
                    ${balance(running)}
                </div>`
            ]);

            exportRows.push([

                reportDate(e.date),
                accountName(e.account),
                e.details,
                e.out,
                e.in,
                running
            ]);
        }

        exportRows.push([

            "TOTAL", "", "",
            round(totalOut),
            round(totalIn),
            running
        ]);

        showReport(`

            ${reportHeader(
                "CASH BOOK REPORT",
                (from ? reportDate(from) : "Beginning") +
                " TO " +
                (to ? reportDate(to) : "All Dates")
            )}

            <p>
                <strong>Account:</strong>
                ${esc(accountName(fund))}
            </p>

            ${table(

                headers,

                rows,

                `<tr>

                    <td colspan="3">TOTAL</td>

                    <td class="negative amount">
                        ${money(totalOut)}
                    </td>

                    <td class="positive amount">
                        ${money(totalIn)}
                    </td>

                    <td class="amount">
                        ${balance(running)}
                    </td>

                </tr>`
            )}

            <div class="form-grid">

                <div class="panel">
                    <label>Previous Balance</label>
                    <h3>${balance(opening)}</h3>
                </div>

                <div class="panel">
                    <label>Total Banam</label>
                    <h3 class="negative">
                        ${money(totalOut)}
                    </h3>
                </div>

                <div class="panel">
                    <label>Total Jama</label>
                    <h3 class="positive">
                        ${money(totalIn)}
                    </h3>
                </div>

                <div class="panel">
                    <label>Closing Balance</label>
                    <h3>${balance(running)}</h3>
                </div>

            </div>
        `);

        return true;
    }

    $("cr-generate").onclick = generate;

    $("cr-print").onclick = () => {

        if (generate()) {
            printCurrentReport(false);
        }
    };

    $("cr-export").onclick = () => {

        if (generate()) {

            downloadCSV(
                "Cash-Book-" + today() + ".csv",
                headers,
                exportRows
            );
        }
    };

    $("cr-from").onchange = generate;
    $("cr-to").onchange = generate;
    $("cr-fund").onchange = generate;

    generate();
}

/* =====================================
   PROFIT & LOSS CALCULATIONS
===================================== */

function profitCalculation(from = "", to = "") {

    const entries = postings().filter(p =>

        (!from || p.date >= from) &&
        (!to || p.date <= to)
    );

    const income = [];
    const expenses = [];

    for (const a of db.accounts) {

        if (!["Income","Expense"].includes(a.type)) {
            continue;
        }

        const movement = round(

            entries.filter(p => p.account === a.id)

                .reduce((sum,p) =>

                    sum + p.debit - p.credit,

                0)
        );

        if (a.type === "Income") {

            income.push({
                name: a.name,
                amount: -movement
            });

        } else {

            expenses.push({
                name: a.name,
                amount: movement
            });
        }
    }

    const totalIncome = round(

        income.reduce(
            (sum,a) => sum + a.amount, 0
        )
    );

    const totalExpense = round(

        expenses.reduce(
            (sum,a) => sum + a.amount, 0
        )
    );

    return {

        income,
        expenses,
        totalIncome,
        totalExpense,

        netProfit: round(
            totalIncome - totalExpense
        )
    };
}

/* =====================================
   PROFIT & LOSS REPORT
===================================== */

function profitLossPage() {

    content("PROFIT & LOSS", `

        <div class="form-grid">

            <div>
                <label>From Date</label>
                <input id="pl-from" type="date"
                    value="${today().slice(0,7)}-01">
            </div>

            <div>
                <label>To Date</label>
                <input id="pl-to" type="date"
                    value="${today()}">
            </div>

        </div>

        <div class="actions">

            <button class="save" id="pl-generate">
                Generate Report
            </button>

            <button id="pl-print">
                PDF / Print
            </button>

            <button id="pl-export">
                Excel Export
            </button>

        </div>

        <div id="report-result"></div>
    `);

    let exportRows = [];

    function generate() {

        const from = $("pl-from").value;
        const to = $("pl-to").value;

        if (from && to && from > to) {

            alert("Check date range");
            return false;
        }

        const p = profitCalculation(from,to);

        const sales = db.sales.filter(s =>

            (!from || s.date >= from) &&
            (!to || s.date <= to)
        );

        let gross = 0;
        let totalTon = 0;

        const taxes = {
            royalty: 0,
            fbr: 0,
            baloch: 0,
            jamadari: 0
        };

        for (const s of sales) {

            const c = saleCalc(s);

            gross += c.gross;
            totalTon += c.ton;

            for (const key of Object.keys(taxes)) {

                taxes[key] += c.taxes[key];
            }
        }

        const totalTax = round(

            Object.values(taxes)
                .reduce((sum,v) => sum + v,0)
        );

        const rows = [

            [
                "<strong>COAL SALE SUMMARY</strong>",
                ""
            ],

            ["Total Ton",
                Number(totalTon.toFixed(3))],

            ["Gross Coal Sale", money(gross)],

            ...Object.keys(taxes).map(key => [

                esc(taxNames[key]),

                `<span class="negative">
                    ${money(taxes[key])}
                </span>`
            ]),

            ["Total Tax Deductions",
                money(totalTax)],

            ["<strong>Net Coal Sale / Saafi</strong>",
                balance(gross - totalTax)],

            ["<strong>INCOME</strong>", ""],

            ...p.income.map(a => [

                esc(a.name),
                balance(a.amount)
            ]),

            ["<strong>TOTAL INCOME</strong>",
                balance(p.totalIncome)],

            ["<strong>EXPENSES</strong>", ""],

            ...p.expenses.map(a => [

                esc(a.name),

                `<span class="negative">
                    ${money(a.amount)}
                </span>`
            ]),

            ["<strong>TOTAL EXPENSES</strong>",
                money(p.totalExpense)]
        ];

        exportRows = [

            ["Total Ton", totalTon],
            ["Gross Coal Sale", gross],

            ...Object.keys(taxes).map(key => [
                taxNames[key], taxes[key]
            ]),

            ["Total Tax Deductions", totalTax],

            ["Net Coal Sale", gross - totalTax],

            ["INCOME", ""],

            ...p.income.map(a => [
                a.name,a.amount
            ]),

            ["TOTAL INCOME",p.totalIncome],

            ["EXPENSES",""],

            ...p.expenses.map(a => [
                a.name,a.amount
            ]),

            ["TOTAL EXPENSES",p.totalExpense],

            ["NET PROFIT / LOSS",p.netProfit]
        ];

        showReport(`

            ${reportHeader(

                "PROFIT & LOSS STATEMENT",

                (from ? reportDate(from) : "Beginning") +
                " TO " +
                (to ? reportDate(to) : "All Dates")
            )}

            ${table(

                ["Particulars","Amount (Rs.)"],

                rows,

                `<tr>

                    <td>NET PROFIT / LOSS</td>

                    <td class="amount">
                        ${balance(p.netProfit)}
                    </td>

                </tr>`
            )}

            <div style="text-align:center;
                margin:20px 0;
                padding:15px;
                background:#eef2f6">

                <strong>
                    ${p.netProfit >= 0 ?
                        "NET PROFIT" : "NET LOSS"}
                </strong>

                <h2>${balance(p.netProfit)}</h2>

            </div>

            <p style="font-size:12px">
                Coal sale summary is informational.
                Net profit is calculated from income
                and expense account movements.
            </p>
        `);

        return true;
    }

    $("pl-generate").onclick = generate;

    $("pl-print").onclick = () => {

        if (generate()) {
            printCurrentReport(false);
        }
    };

    $("pl-export").onclick = () => {

        if (generate()) {

            downloadCSV(

                "Profit-Loss-" + today() + ".csv",

                ["Particulars","Amount"],

                exportRows
            );
        }
    };

    generate();
}

/* =====================================
   BALANCE SHEET
===================================== */

function balanceSheetPage() {

    content("BALANCE SHEET", `

        <div class="form-grid">

            <div>
                <label>Closing Date</label>
                <input id="bs-date" type="date"
                    value="${today()}">
            </div>

        </div>

        <div class="actions">

            <button class="save" id="bs-generate">
                Generate Balance Sheet
            </button>

            <button id="bs-print">
                PDF / Print
            </button>

            <button id="bs-export">
                Excel Export
            </button>

        </div>

        <div id="report-result"></div>
    `);

    let exportRows = [];

    function generate() {

        const date = $("bs-date").value;

        if (!date) {

            alert("Select closing date");
            return false;
        }

        const assets = [];
        const liabilities = [];
        const equity = [];
        const unclassified = [];

        let retainedProfit = 0;

        for (const a of db.accounts) {

            const b = accountBalance(a.id,date);

            if (b === 0) continue;

            if (
                a.type === "Income" ||
                a.type === "Expense"
            ) {

                retainedProfit -= b;
                continue;
            }

            if (a.type === "Capital") {

                equity.push({
                    name: a.name,
                    amount: -b
                });

                continue;
            }

            if (a.type === "Other") {

                unclassified.push({
                    name: a.name,
                    amount: b
                });

                continue;
            }

            if (b > 0) {

                assets.push({
                    name: a.name,
                    amount: b
                });

            } else {

                liabilities.push({
                    name: a.name,
                    amount: -b
                });
            }
        }

        equity.push({

            name: "Accumulated Profit / Loss",

            amount: round(retainedProfit)
        });

        const sum = list => round(

            list.reduce(
                (total,a) => total + a.amount,0
            )
        );

        const totalAssets = sum(assets);
        const totalLiabilities = sum(liabilities);
        const totalEquity = sum(equity);

        const totalLE = round(

            totalLiabilities + totalEquity
        );

        const difference = round(

            totalAssets - totalLE
        );

        const left = [

            {
                name:"LIABILITIES",
                heading:true
            },

            ...liabilities,

            {
                name:"TOTAL LIABILITIES",
                amount:totalLiabilities,
                total:true
            },

            {
                name:"EQUITY & CAPITAL",
                heading:true
            },

            ...equity,

            {
                name:"TOTAL EQUITY",
                amount:totalEquity,
                total:true
            }
        ];

        const right = [

            {
                name:"ASSETS",
                heading:true
            },

            ...assets
        ];

        function renderCell(item) {

            if (!item) return ["",""];

            if (item.heading) {

                return [

                    `<strong style="color:#10243e">
                        ${esc(item.name)}
                    </strong>`,

                    ""
                ];
            }

            return [

                item.total
                    ? `<strong>${esc(item.name)}</strong>`
                    : esc(item.name),

                `<div class="amount">
                    ${balance(item.amount)}
                </div>`
            ];
        }

        const rows = [];

        for (
            let i = 0;
            i < Math.max(left.length,right.length);
            i++
        ) {

            rows.push([

                ...renderCell(left[i]),

                ...renderCell(right[i])
            ]);
        }

        const balanced =

            Math.abs(difference) < 0.005 &&
            unclassified.length === 0;

        exportRows = [

            ["LIABILITIES",""],

            ...liabilities.map(a => [
                a.name,a.amount
            ]),

            ["TOTAL LIABILITIES",totalLiabilities],

            ["EQUITY",""],

            ...equity.map(a => [
                a.name,a.amount
            ]),

            ["TOTAL EQUITY",totalEquity],

            ["TOTAL LIABILITIES & EQUITY",totalLE],

            ["ASSETS",""],

            ...assets.map(a => [
                a.name,a.amount
            ]),

            ["TOTAL ASSETS",totalAssets],

            ["DIFFERENCE",difference],

            ["UNCLASSIFIED ACCOUNTS",""],

            ...unclassified.map(a => [
                a.name,a.amount
            ])
        ];

        showReport(`

            ${reportHeader(

                "BALANCE SHEET",

                "AS ON " + reportDate(date)
            )}

            ${table(

                [
                    "Liabilities & Equity",
                    "Amount (Rs.)",
                    "Assets",
                    "Amount (Rs.)"
                ],

                rows,

                `<tr>

                    <td>TOTAL LIABILITIES & EQUITY</td>

                    <td class="amount">
                        ${money(totalLE)}
                    </td>

                    <td>TOTAL ASSETS</td>

                    <td class="amount">
                        ${money(totalAssets)}
                    </td>

                </tr>`
            )}

            <div style="padding:15px;
                text-align:center;
                margin-top:15px;
                border:1px solid #cbd5e1">

                <strong class="${balanced ?
                    "positive" : "negative"}">

                    ${balanced
                        ? "BALANCE SHEET MATCHED"
                        : "BALANCE SHEET NEEDS REVIEW"}

                </strong>

                <p>

                    Difference:

                    ${difference.toLocaleString("en-PK", {
                        minimumFractionDigits:2,
                        maximumFractionDigits:2
                    })}

                </p>

            </div>

            ${unclassified.length ? `

                <h3>Unclassified Accounts</h3>

                ${table(

                    ["Account","Balance"],

                    unclassified.map(a => [

                        esc(a.name),
                        balance(a.amount)
                    ])
                )}

            ` : ""}

            ${!balanced ? `

                <p class="negative">

                    Check opening balances,
                    capital accounts and account types.
                    No automatic adjustment has been made.

                </p>

            ` : ""}

        `);

        return true;
    }

    $("bs-generate").onclick = generate;

    $("bs-print").onclick = () => {

        if (generate()) {
            printCurrentReport(true);
        }
    };

    $("bs-export").onclick = () => {

        if (generate()) {

            downloadCSV(

                "Balance-Sheet-" + dateForExport() + ".csv",

                ["Particulars","Amount"],

                exportRows
            );
        }
    };

    function dateForExport() {
        return $("bs-date").value || today();
    }

    $("bs-date").onchange = generate;

    generate();
}

/* REGISTER FINANCIAL REPORTS */

pages["cash-report"] = cashReportPage;

pages["profit-loss"] = profitLossPage;

pages["balance-sheet"] = balanceSheetPage;

/* =====================================
   MKB ACCOUNTING
   PARTNER PROFIT SHARING
===================================== */

function getPartners() {

    if (!Array.isArray(db.partners)) {

        db.partners = [

            {
                id: "partner-1",
                name: "JAHANGIR KHAN",
                percent: 62.5
            },

            {
                id: "partner-2",
                name: "KHUDA NAZAR",
                percent: 32.5
            },

            {
                id: "partner-3",
                name: "ALAM KHAN",
                percent: 5
            }
        ];
    }

    return db.partners;
}

/* PARTNER MASTER */

function partnersPage() {

    content("PARTNER MASTER", `

        <form id="partner-form">

            <div class="table-wrap">

                <table>

                    <thead>
                        <tr>
                            <th>Partner Name</th>
                            <th>Share %</th>
                            <th>Action</th>
                        </tr>
                    </thead>

                    <tbody id="partner-rows"></tbody>

                    <tfoot>
                        <tr>
                            <td>TOTAL SHARE</td>
                            <td id="partner-total">0%</td>
                            <td></td>
                        </tr>
                    </tfoot>

                </table>

            </div>

            <button type="button"
                class="btn"
                id="add-partner">

                + Add Partner

            </button>

            <div class="actions">

                <button type="submit" class="save">
                    Save Partners
                </button>

                <button type="button"
                    data-page="profit-sharing">

                    Profit Sharing Report

                </button>

            </div>

        </form>
    `);

    function calculateTotal() {

        const total = Array.from(

            $("partner-rows")
                .querySelectorAll(".partner-percent")

        ).reduce((sum,input) =>

            sum + num(input.value),0
        );

        $("partner-total").textContent =
            round(total) + "%";

        $("partner-total").className =
            Math.abs(total - 100) < 0.000001
                ? "positive" : "negative";
    }

    function addPartner(p = {}) {

        const tr = document.createElement("tr");

        tr.dataset.id = p.id || uid();

        tr.innerHTML = `

            <td>

                <input class="partner-name"
                    placeholder="Partner Name"
                    value="${esc(p.name)}"
                    required>

            </td>

            <td>

                <input class="partner-percent"
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value="${p.percent ?? ""}"
                    required>

            </td>

            <td>

                <button type="button"
                    class="btn delete remove-partner">
                    X
                </button>

            </td>
        `;

        $("partner-rows").appendChild(tr);

        tr.querySelector(".partner-percent")
            .oninput = calculateTotal;

        tr.querySelector(".remove-partner")
            .onclick = () => {

                tr.remove();
                calculateTotal();
            };

        calculateTotal();
    }

    getPartners().forEach(addPartner);

    $("add-partner").onclick =
        () => addPartner();

    $("partner-form").onsubmit = e => {

        e.preventDefault();

        const partners = Array.from(

            $("partner-rows")
                .querySelectorAll("tr")

        ).map(tr => ({

            id: tr.dataset.id,

            name: tr.querySelector(".partner-name")
                .value.trim(),

            percent: num(
                tr.querySelector(".partner-percent")
                    .value
            )
        }));

        if (!partners.length ||
            partners.some(p => !p.name ||
                p.percent < 0 ||
                p.percent > 100)) {

            alert("Check partner names and shares");
            return;
        }

        const names = partners.map(
            p => p.name.toLowerCase()
        );

        if (new Set(names).size !== names.length) {

            alert("Duplicate partner name");
            return;
        }

        const total = partners.reduce(

            (sum,p) => sum + p.percent,0
        );

        if (Math.abs(total - 100) > 0.000001) {

            alert("Total partner share must be 100%");
            return;
        }

        if (changeData(
            "Partner Shares Updated",
            () => {
                db.partners = partners;
            }
        )) {

            alert("Partners saved successfully");

            partnersPage();
        }
    };
}

/* =====================================
   PROFIT SHARING REPORT
===================================== */

function profitSharingPage() {

    content("PARTNER PROFIT SHARING", `

        <div class="form-grid">

            <div>

                <label>From Date</label>

                <input id="ps-from"
                    type="date"
                    value="${today().slice(0,7)}-01">

            </div>

            <div>

                <label>To Date</label>

                <input id="ps-to"
                    type="date"
                    value="${today()}">

            </div>

            <div>

                <label>Profit Calculation</label>

                <select id="ps-mode">

                    <option value="auto">
                        Automatic Net Profit
                    </option>

                    <option value="manual">
                        Manual Net Profit
                    </option>

                </select>

            </div>

            <div>

                <label>Net Profit / Loss</label>

                <input id="ps-profit"
                    type="number"
                    step="0.01"
                    readonly>

            </div>

        </div>

        <div class="actions">

            <button class="save"
                id="ps-generate">

                Calculate Profit Share

            </button>

            <button data-page="partners">
                Edit Partners
            </button>

            <button id="ps-print">
                PDF / Print
            </button>

            <button id="ps-export">
                Excel Export
            </button>

        </div>

        <div id="report-result"></div>
    `);

    let exportRows = [];

    function generate() {

        const from = $("ps-from").value;
        const to = $("ps-to").value;

        const mode = $("ps-mode").value;

        if (from && to && from > to) {

            alert("Check date range");
            return false;
        }

        if (mode === "auto") {

            $("ps-profit").value =
                profitCalculation(from,to).netProfit;
        }

        const profit = round(
            num($("ps-profit").value)
        );

        const partners = getPartners();

        const totalPercent = partners.reduce(

            (sum,p) => sum + num(p.percent),0
        );

        if (!partners.length ||
            Math.abs(totalPercent - 100) > 0.000001) {

            alert("Partner shares must total 100%");
            return false;
        }

        /* DISTRIBUTION WITH EXACT TOTAL */

        const totalCents =
            Math.round(profit * 100);

        const absoluteCents =
            Math.abs(totalCents);

        const sign =
            totalCents < 0 ? -1 : 1;

        const allocation = partners.map((p,i) => {

            const exact =
                absoluteCents * p.percent / 100;

            return {

                index: i,
                cents: Math.floor(exact),
                fraction: exact - Math.floor(exact)
            };
        });

        let remaining = absoluteCents -

            allocation.reduce(
                (sum,a) => sum + a.cents,0
            );

        const ranked = [...allocation].sort(

            (a,b) =>
                b.fraction - a.fraction ||
                a.index - b.index
        );

        for (let i = 0; i < remaining; i++) {

            ranked[i % ranked.length].cents++;
        }

        const rows = [];

        exportRows = [];

        let totalDistributed = 0;

        partners.forEach((p,i) => {

            const share =

                sign * allocation[i].cents / 100;

            totalDistributed += share;

            rows.push([

                i + 1,

                esc(p.name),

                p.percent + "%",

                `<div class="amount">
                    ${balance(share)}
                </div>`
            ]);

            exportRows.push([

                i + 1,
                p.name,
                p.percent,
                share
            ]);
        });

        totalDistributed = round(totalDistributed);

        exportRows.push([

            "",
            "TOTAL",
            100,
            totalDistributed
        ]);

        showReport(`

            ${reportHeader(

                "PARTNER PROFIT SHARING",

                (from ? reportDate(from) : "Beginning") +
                " TO " +
                (to ? reportDate(to) : "All Dates")
            )}

            <div style="text-align:center;
                padding:18px;
                background:#eef2f6;
                margin-bottom:20px">

                <strong>

                    ${profit >= 0 ?
                        "TOTAL NET PROFIT" :
                        "TOTAL NET LOSS"}

                </strong>

                <h2>
                    ${balance(profit)}
                </h2>

                <p>

                    ${mode === "auto"
                        ? "Automatic calculation"
                        : "Manual profit calculation"}

                </p>

            </div>

            ${table(

                [
                    "Sr.",
                    "Partner Name",
                    "Share %",
                    "Amount (Rs.)"
                ],

                rows,

                `<tr>

                    <td colspan="2">
                        TOTAL DISTRIBUTED
                    </td>

                    <td>100%</td>

                    <td class="amount">
                        ${balance(totalDistributed)}
                    </td>

                </tr>`
            )}

            <p style="text-align:right">

                <strong>Difference:</strong>

                ${round(
                    profit - totalDistributed
                ).toFixed(2)}

            </p>

            <p style="font-size:12px">

                This report calculates proposed
                profit allocation only.
                No capital or payment entries
                have been posted.

            </p>

        `);

        return true;
    }

    $("ps-mode").onchange = () => {

        $("ps-profit").readOnly =
            $("ps-mode").value === "auto";

        generate();
    };

    $("ps-profit").oninput = generate;

    $("ps-from").onchange = generate;
    $("ps-to").onchange = generate;

    $("ps-generate").onclick = generate;

    $("ps-print").onclick = () => {

        if (generate()) {

            printCurrentReport(false);
        }
    };

    $("ps-export").onclick = () => {

        if (generate()) {

            downloadCSV(

                "Profit-Sharing-" + today() + ".csv",

                [
                    "Sr.",
                    "Partner Name",
                    "Share %",
                    "Amount"
                ],

                exportRows
            );
        }
    };

    generate();
}

/* REGISTER PARTNER MODULE */

pages.partners = partnersPage;

pages["profit-sharing"] = profitSharingPage;

/* ADD DESKTOP MENU OPTIONS */

const mkbMasterMenu = Array.from(

    document.querySelectorAll(".menu")

).find(menu =>

    menu.firstElementChild?.textContent.trim()
        === "Master"
);

if (mkbMasterMenu) {

    mkbMasterMenu.querySelector(".dropdown")
        .insertAdjacentHTML("beforeend", `

            <button data-page="partners">
                Partner Master
            </button>

        `);
}

const mkbReportsMenu = Array.from(

    document.querySelectorAll(".menu")

).find(menu =>

    menu.firstElementChild?.textContent.trim()
        === "Reports"
);

if (mkbReportsMenu) {

    mkbReportsMenu.querySelector(".dropdown")
        .insertAdjacentHTML("beforeend", `

            <button data-page="profit-sharing">
                Profit Sharing
            </button>

        `);
}

/* ADD MOBILE REPORT OPTIONS */

const mkbOriginalReportsPage = pages.reports;

pages.reports = function() {

    mkbOriginalReportsPage();

    $("page-content").insertAdjacentHTML(
        "beforeend", `

        <div class="form-grid"
            style="margin-top:15px">

            <button class="btn"
                data-page="profit-sharing">

                Profit Sharing

            </button>

            <button class="btn"
                data-page="partners">

                Partner Master

            </button>

        </div>
    `);
};

/* =====================================
   MKB ACCOUNTING
   BACKUP, RESTORE & ENTRY HISTORY
===================================== */

function downloadBackup(data, prefix = "MKB-Backup") {

    const stamp = new Date().toISOString()
        .replace(/[:.]/g, "-");

    const blob = new Blob(

        [JSON.stringify(data, null, 2)],

        {type: "application/json"}
    );

    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");

    link.href = url;

    link.download =
        prefix + "-" + stamp + ".json";

    document.body.appendChild(link);

    link.click();
    link.remove();

    setTimeout(() => {

        URL.revokeObjectURL(url);

    }, 2000);
}

/* =====================================
   BACKUP PAGE
===================================== */

function advancedBackupPage() {

    content("DATA BACKUP", `

        <div class="panel">

            <h3>Complete Data Backup</h3>

            <p>
                Download all accounts, sales,
                cash book entries, settings,
                partners and entry history.
            </p>

        </div>

        <div class="form-grid">

            <div class="panel">
                <label>Total Accounts</label>
                <h2>${db.accounts.length}</h2>
            </div>

            <div class="panel">
                <label>Sale Records</label>
                <h2>${db.sales.length}</h2>
            </div>

            <div class="panel">
                <label>Cash Book Records</label>
                <h2>${db.cash.length}</h2>
            </div>

            <div class="panel">
                <label>Cash Book Entries</label>

                <h2>
                    ${db.cash.reduce(
                        (sum,b) =>
                            sum + b.rows.length,0
                    )}
                </h2>
            </div>

            <div class="panel">
                <label>Last Backup Requested</label>

                <p>
                    ${esc(
                        localStorage.getItem(
                            KEY + "_LAST_BACKUP"
                        ) || "Not available"
                    )}
                </p>
            </div>

        </div>

        <div class="actions">

            <button class="save"
                id="download-full-backup">

                Download Backup

            </button>

            <button data-page="restore">

                Restore Backup

            </button>

            <button data-page="history">

                Entry History

            </button>

        </div>

        <div class="panel">

            <strong>Backup Instructions</strong>

            <p>
                Desktop: Keep a copy in your
                MKB Accounting Backup folder.
            </p>

            <p>
                Mobile: Keep a copy in Downloads
                or another safe folder.
            </p>

            <p>
                Do not upload accounting backups
                to a public GitHub repository.
            </p>

        </div>
    `);

    $("download-full-backup").onclick = () => {

        getPartners();

        downloadBackup(db);

        localStorage.setItem(

            KEY + "_LAST_BACKUP",

            new Date().toLocaleString("en-PK")
        );

        advancedBackupPage();
    };
}

/* =====================================
   BACKUP VALIDATION
===================================== */

function validateBackup(data) {

    function check(condition, message) {

        if (!condition) {
            throw new Error(message);
        }
    }

    function validAmount(value) {

        return typeof value === "number" &&
            Number.isFinite(value) &&
            Math.abs(value) <= 1e12;
    }

    function validDate(value) {

        if (
            typeof value !== "string" ||
            !/^\d{4}-\d{2}-\d{2}$/.test(value)
        ) return false;

        const d = new Date(value + "T00:00:00Z");

        return Number.isFinite(d.getTime()) &&
            d.toISOString().slice(0,10) === value;
    }

    function uniqueIds(list, name) {

        const ids = new Set();

        for (const item of list) {

            check(
                item &&
                typeof item.id === "string" &&
                item.id.length > 0,

                "Invalid ID in " + name
            );

            check(
                !ids.has(item.id),
                "Duplicate ID in " + name
            );

            ids.add(item.id);
        }

        return ids;
    }

    check(
        data &&
        typeof data === "object" &&
        !Array.isArray(data),

        "Invalid backup file"
    );

    check(
        data.version === 1,
        "Unsupported backup version"
    );

    for (const key of [

        "accounts",
        "sales",
        "cash",
        "cities",
        "items",
        "history"

    ]) {

        check(
            Array.isArray(data[key]),
            "Missing or invalid " + key
        );
    }

    const accountIds =
        uniqueIds(data.accounts, "accounts");

    uniqueIds(data.sales, "sales");
    uniqueIds(data.cash, "cash book");
    uniqueIds(data.items, "items");

    const accountMap = new Map(

        data.accounts.map(a => [a.id,a])
    );

    const names = new Set();

    for (const a of data.accounts) {

        check(

            typeof a.name === "string" &&
            a.name.trim().length > 0,

            "Invalid account name"
        );

        check(

            accountTypes.includes(a.type),

            "Invalid account type: " + a.name
        );

        check(

            validAmount(a.opening),

            "Invalid opening balance: " + a.name
        );

        const name =
            a.name.trim().toLowerCase();

        check(
            !names.has(name),
            "Duplicate account: " + a.name
        );

        names.add(name);
    }

    const requiredAccounts = {

        cash: "Cash",
        mcb: "Bank",
        meezan: "Bank",
        royalty: "Payable",
        fbr: "Payable",
        baloch: "Payable",
        jamadari: "Payable",
        saafi: "Income"
    };

    for (const [id,type] of
        Object.entries(requiredAccounts)) {

        check(

            accountMap.get(id)?.type === type,

            "Missing or invalid system account: " + id
        );
    }

    check(

        data.rates &&
        typeof data.rates === "object",

        "Missing tax settings"
    );

    for (const key of Object.keys(taxNames)) {

        check(

            validAmount(data.rates[key]) &&
            data.rates[key] >= 0,

            "Invalid tax setting: " + key
        );
    }

    for (const item of data.items) {

        check(

            typeof item.name === "string" &&
            item.name.trim() &&
            validAmount(item.rate) &&
            item.rate >= 0,

            "Invalid item master record"
        );
    }

    for (const s of data.sales) {

        check(

            validDate(s.date),

            "Invalid sale date"
        );

        check(

            accountIds.has(s.customer) &&
            accountMap.get(s.customer).type === "Customer",

            "Sale customer account missing or invalid"
        );

        check(

            Number.isSafeInteger(s.transNo) &&
            s.transNo > 0,

            "Invalid sale transaction number"
        );

        check(

            Array.isArray(s.items) &&
            s.items.length > 0,

            "Sale items missing"
        );

        for (const item of s.items) {

            check(

                validAmount(item.ton) &&
                item.ton > 0 &&
                validAmount(item.rate) &&
                item.rate >= 0,

                "Invalid sale quantity or rate"
            );
        }

        check(
            s.rates &&
            typeof s.rates === "object",
            "Sale tax rates missing"
        );

        for (const key of Object.keys(taxNames)) {

            check(

                validAmount(s.rates[key]) &&
                s.rates[key] >= 0,

                "Invalid historical tax rate"
            );
        }

        const c = saleCalc(s);

        check(

            validAmount(c.gross) &&
            validAmount(c.totalTax) &&
            validAmount(c.saafi),

            "Invalid calculated sale amount"
        );
    }

    for (const b of data.cash) {

        check(

            validDate(b.date),

            "Invalid cash book date"
        );

        check(

            ["Cash","Bank"].includes(
                accountMap.get(b.fund)?.type
            ),

            "Invalid cash or bank account"
        );

        check(

            Number.isSafeInteger(b.transNo) &&
            b.transNo > 0,

            "Invalid cash book transaction number"
        );

        check(

            Array.isArray(b.rows) &&
            b.rows.length > 0,

            "Cash book entries missing"
        );

        for (const r of b.rows) {

            check(

                accountIds.has(r.account) &&
                r.account !== b.fund,

                "Invalid cash book entry account"
            );

            check(

                validAmount(r.out) &&
                validAmount(r.in) &&
                r.out >= 0 &&
                r.in >= 0,

                "Invalid cash book amount"
            );

            check(

                (r.out > 0 && r.in === 0) ||
                (r.in > 0 && r.out === 0),

                "Invalid Banam / Jama entry"
            );
        }
    }

    if (data.partners !== undefined) {

        check(

            Array.isArray(data.partners) &&
            data.partners.length > 0,

            "Invalid partners"
        );

        uniqueIds(data.partners, "partners");

        let total = 0;

        for (const p of data.partners) {

            check(

                typeof p.name === "string" &&
                p.name.trim() &&
                validAmount(p.percent) &&
                p.percent >= 0 &&
                p.percent <= 100,

                "Invalid partner details"
            );

            total += p.percent;
        }

        check(

            Math.abs(total - 100) < 0.000001,

            "Partner shares must total 100%"
        );
    }

    return true;
}

/* =====================================
   RESTORE BACKUP
===================================== */

function restorePage() {

    content("RESTORE BACKUP", `

        <div class="panel">

            <h3>Select Backup File</h3>

            <p>
                Select a JSON backup created
                by the new MKB Accounting software.
            </p>

            <input id="restore-file"
                type="file"
                accept=".json,application/json">

        </div>

        <div id="restore-preview"></div>

        <div class="actions">

            <button class="save"
                id="restore-confirm"
                disabled>

                Restore Complete Data

            </button>

            <button data-page="backup">

                Cancel

            </button>

        </div>

        <p class="negative">

            Restore will replace the current
            data on this device.

        </p>
    `);

    let candidate = null;

    const fileInput = $("restore-file");
    const preview = $("restore-preview");
    const confirmButton = $("restore-confirm");

    let selection = 0;

    fileInput.onchange = async () => {

        const currentSelection = ++selection;

        candidate = null;
        confirmButton.disabled = true;

        const file = fileInput.files[0];

        if (!file) {

            preview.innerHTML = "";
            return;
        }

        try {

            if (file.size > 20 * 1024 * 1024) {

                throw new Error(
                    "Backup file is too large"
                );
            }

            const data = JSON.parse(
                await file.text()
            );

            if (
                currentSelection !== selection ||
                !fileInput.isConnected
            ) return;

            validateBackup(data);

            candidate = data;

            preview.innerHTML = `

                <div class="panel">

                    <h3 class="positive">
                        Backup Structure Valid
                    </h3>

                    <p>
                        File: ${esc(file.name)}
                    </p>

                    <p>
                        Accounts:
                        ${data.accounts.length}
                    </p>

                    <p>
                        Sales:
                        ${data.sales.length}
                    </p>

                    <p>
                        Cash Books:
                        ${data.cash.length}
                    </p>

                    <p>
                        Partners:
                        ${data.partners?.length || 0}
                    </p>

                </div>
            `;

            confirmButton.disabled = false;

        } catch(error) {

            if (
                currentSelection !== selection ||
                !fileInput.isConnected
            ) return;

            preview.innerHTML = `

                <div class="panel negative">

                    ${esc(error.message)}

                    <p>
                        Existing data has not
                        been changed.
                    </p>

                </div>
            `;
        }
    };

    confirmButton.onclick = () => {

        if (!candidate) return;

        if (!confirm(

            "Restore will replace all current data. Continue?"

        )) return;

        try {

            validateBackup(candidate);

            downloadBackup(

                db,

                "MKB-Before-Restore"
            );

        } catch(error) {

            alert(error.message);
            return;
        }

        if (!confirm(

            "Check that the safety backup has downloaded. Restore now?"

        )) return;

        const previous = db;

        const restored = JSON.parse(
            JSON.stringify(candidate)
        );

        restored.history.push({

            id: uid(),

            date: new Date().toISOString(),

            action: "Complete Backup Restored"
        });

        try {

            localStorage.setItem(

                KEY,

                JSON.stringify(restored)
            );

        } catch(error) {

            db = previous;

            alert(
                "Restore failed. Existing data was not replaced."
            );

            return;
        }

        db = restored;

        alert("Backup restored successfully");

        location.reload();
    };
}

/* =====================================
   ENTRY HISTORY
===================================== */

function historyPage() {

    content("ENTRY HISTORY", `

        <div class="form-grid">

            <div>
                <label>From Date</label>
                <input id="history-from"
                    type="date">
            </div>

            <div>
                <label>To Date</label>
                <input id="history-to"
                    type="date"
                    value="${today()}">
            </div>

            <div>
                <label>Find Activity</label>
                <input id="history-search"
                    placeholder="Sale, Cash, Account">
            </div>

        </div>

        <div class="actions">

            <button class="save"
                id="history-export">

                Excel Export

            </button>

            <button data-page="sale-records">
                Correct Sale Entry
            </button>

            <button data-page="cash-records">
                Correct Cash Entry
            </button>

            <button data-page="accounts">
                Correct Account
            </button>

        </div>

        <div id="history-result"></div>
    `);

    let rawRows = [];

    function render() {

        const from = $("history-from").value;
        const to = $("history-to").value;

        const q = $("history-search")
            .value.trim().toLowerCase();

        const list = [...db.history]

            .filter(h => {

                const d = new Date(h.date);

                if (!Number.isFinite(
                    d.getTime()
                )) return false;

                const localDate =

                    d.getFullYear() + "-" +

                    String(d.getMonth()+1)
                        .padStart(2,"0") + "-" +

                    String(d.getDate())
                        .padStart(2,"0");

                if (from && localDate < from) {
                    return false;
                }

                if (to && localDate > to) {
                    return false;
                }

                return String(h.action || "")
                    .toLowerCase().includes(q);
            })

            .sort((a,b) =>

                String(b.date).localeCompare(
                    String(a.date)
                )
            );

        rawRows = list.map((h,i) => [

            i + 1,

            new Date(h.date)
                .toLocaleDateString("en-GB"),

            new Date(h.date)
                .toLocaleTimeString("en-GB"),

            h.action
        ]);

        $("history-result").innerHTML = table(

            [
                "Sr.",
                "Date",
                "Time",
                "Activity"
            ],

            rawRows.map(row => row.map(esc))
        );
    }

    $("history-from").onchange = render;
    $("history-to").onchange = render;
    $("history-search").oninput = render;

    $("history-export").onclick = () => {

        render();

        downloadCSV(

            "Entry-History-" + today() + ".csv",

            ["Sr.","Date","Time","Activity"],

            rawRows
        );
    };

    render();
}

/* =====================================
   MOBILE & DESKTOP UTILITIES
===================================== */

function utilitiesPage() {

    const options = [

        ["backup","Data Backup"],

        ["restore","Restore Backup"],

        ["history","Entry History"],

        ["settings","Tax Settings"],

        ["cities","City Master"],

        ["items","Item Master"],

        ["partners","Partner Master"],

        ["sale-records","Sale Records"],

        ["cash-records","Cash Book Records"]
    ];

    content("TOOLS & SETTINGS", `

        <div class="form-grid">

            ${options.map(([page,name]) => `

                <button class="btn"
                    style="min-height:60px"
                    data-page="${esc(page)}">

                    ${esc(name)}

                </button>

            `).join("")}

        </div>
    `);
}

/* REGISTER MODULES */

pages.backup = advancedBackupPage;

pages.restore = restorePage;

pages.history = historyPage;

pages.utilities = utilitiesPage;

/* DESKTOP FILE MENU */

const mkbFileMenu = Array.from(

    document.querySelectorAll(".menu")

).find(menu =>

    menu.firstElementChild?.textContent.trim()
        === "File"
);

if (mkbFileMenu) {

    mkbFileMenu.querySelector(".dropdown")
        .insertAdjacentHTML("beforeend", `

            <button data-page="history">
                Entry History
            </button>

            <button data-page="utilities">
                Tools & Settings
            </button>

        `);
}

/* MOBILE TOOLS BUTTON */

const mkbMobileDashboard =
    document.querySelector(".mobile-dashboard");

if (mkbMobileDashboard) {

    mkbMobileDashboard.insertAdjacentHTML(
        "beforeend", `

            <button data-page="utilities">

                Tools & Settings

            </button>

        `
    );
}

/* =====================================
   OLD SOFTWARE COMPATIBILITY
===================================== */

if (!accountTypes.includes("Dasti")) {

    accountTypes.push("Dasti");
}

/* =====================================
   HISTORICAL SALE COMPATIBILITY
===================================== */

const mkbNormalSaleCalc = saleCalc;

saleCalc = function(s) {

    if (!s.legacyAmounts) {

        return mkbNormalSaleCalc(s);
    }

    const old = s.legacyAmounts;

    const taxes = {

        royalty: num(old.royalty),

        fbr: num(old.fbr),

        baloch: num(old.baloch),

        jamadari: num(old.jamadari)
    };

    const totalTax = round(

        Object.values(taxes)
            .reduce((sum,v) => sum + v,0)
    );

    return {

        ton: num(old.ton),

        gross: num(old.gross),

        taxes,

        totalTax,

        saafi: num(old.saafi)
    };
};

/* ORIGINAL SQL DATA ARCHIVE */

function legacyArchivePage() {

    const archive = db.legacyArchive;

    content("OLD SOFTWARE DATA", `

        <div class="panel">

            <h3>Historical Accounting Records</h3>

            <p>
                Original SQL records are preserved
                separately for verification.
            </p>

            ${archive ? `

                <p>
                    Accounts:
                    ${archive.accounts?.length || 0}
                </p>

                <p>
                    Sale Master:
                    ${archive.sales?.length || 0}
                </p>

                <p>
                    Sale Detail:
                    ${archive.saleDetails?.length || 0}
                </p>

                <p>
                    Cash Books:
                    ${archive.cashBooks?.length || 0}
                </p>

                <p>
                    Cash Book Details:
                    ${archive.cashDetails?.length || 0}
                </p>

            ` : `

                <p>
                    Historical data has not
                    been imported yet.
                </p>

            `}

        </div>

        <div class="actions">

            <button data-page="backup">
                Data Backup
            </button>

            <button data-page="utilities">
                Back
            </button>

        </div>
    `);
}

pages["legacy-archive"] = legacyArchivePage;

const mkbPreviousUtilities = pages.utilities;

pages.utilities = function() {

    mkbPreviousUtilities();

    $("page-content").insertAdjacentHTML(

        "beforeend", `

            <div class="actions">

                <button class="btn"
                    data-page="legacy-archive">

                    Old Software Data

                </button>

            </div>

        `
    );
};

/* =====================================
   MKB ACCOUNTING
   PRIVATE SQL ARCHIVE IMPORT
===================================== */

function oldDataImportPage() {

    content("IMPORT OLD SOFTWARE DATA", `

        <div class="panel">

            <h3>Import SQL Archive</h3>

            <p>
                Select MKB-Private-SQL-Archive.json
            </p>

            <input type="file"
                id="old-data-file"
                accept=".json,application/json">

        </div>

        <div id="old-data-preview"></div>

        <div class="actions">

            <button class="save"
                id="old-data-import"
                disabled>

                Import Original Records

            </button>

            <button data-page="legacy-archive">
                View Old Data
            </button>

            <button data-page="utilities">
                Cancel
            </button>

        </div>

    `);

    let archive = null;
    let selection = 0;

    const input = $("old-data-file");
    const preview = $("old-data-preview");
    const importButton = $("old-data-import");

    input.onchange = async function() {

        const current = ++selection;

        archive = null;

        importButton.disabled = true;

        preview.innerHTML = "";

        const file = input.files[0];

        if (!file) return;

        try {

            if (file.size > 20 * 1024 * 1024) {

                throw new Error("File is too large");
            }

            const data = JSON.parse(
                await file.text()
            );

            if (
                current !== selection ||
                !input.isConnected
            ) return;

            if (
                data.format !== "MKB-SQL-Archive-v1"
            ) {

                throw new Error(
                    "Invalid SQL archive format"
                );
            }

            const old = data.legacyArchive;

            const fields = {

                accounts: [
                    "ACID",
                    "ACName",
                    "ACType",
                    "ACDebit",
                    "ACCredit"
                ],

                sales: [
                    "TransID",
                    "TransDate",
                    "CustomerID",
                    "TotalQty",
                    "GrandTotal",
                    "Saafi"
                ],

                saleDetails: [
                    "TransIDM",
                    "Qty",
                    "Rate",
                    "Amount"
                ],

                cashBooks: [
                    "CBDate",
                    "CBPrvCash",
                    "CBBalance"
                ],

                cashDetails: [
                    "CBDDate",
                    "CBDAccountID",
                    "CBDDebit",
                    "CBDCredit"
                ]
            };

            for (const [key,required] of
                Object.entries(fields)) {

                if (!Array.isArray(old?.[key])) {

                    throw new Error(
                        "Missing records: " + key
                    );
                }

                for (const row of old[key]) {

                    if (!row ||
                        !required.every(field =>

                            Object.prototype
                                .hasOwnProperty.call(
                                    row,field
                                )

                        )) {

                        throw new Error(
                            "Invalid record: " + key
                        );
                    }
                }
            }

            archive = old;

            preview.innerHTML = `

                <div class="panel">

                    <h3 class="positive">
                        Archive Structure Verified
                    </h3>

                    ${table(

                        ["Particulars","Records"],

                        [

                            ["Accounts",
                                old.accounts.length],

                            ["Sale Master",
                                old.sales.length],

                            ["Sale Detail",
                                old.saleDetails.length],

                            ["Cash Books",
                                old.cashBooks.length],

                            ["Cash Book Details",
                                old.cashDetails.length]
                        ]
                    )}

                </div>

                <p>
                    Original records will be saved
                    separately. Current ledger
                    balances will not change.
                </p>

            `;

            importButton.disabled = false;

        } catch(error) {

            if (
                current !== selection ||
                !input.isConnected
            ) return;

            preview.innerHTML = `

                <div class="panel negative">

                    ${esc(error.message)}

                </div>

            `;
        }
    };

    importButton.onclick = function() {

        if (!archive) return;

        if (db.legacyArchive) {

            alert(
                "An SQL archive already exists. " +
                "Duplicate import has been blocked."
            );

            return;
        }

        if (!confirm(

            "Save original SQL archive on this device?"

        )) return;

        try {

            downloadBackup(
                db,
                "MKB-Before-SQL-Import"
            );

        } catch(error) {

            alert(error.message);
            return;
        }

        if (!confirm(

            "Verify that the safety backup downloaded. Continue?"

        )) return;

        if (changeData(

            "Original SQL Archive Imported",

            () => {

                db.legacyArchive = JSON.parse(
                    JSON.stringify(archive)
                );
            }

        )) {

            alert(
                "Original SQL records imported successfully"
            );

            legacyArchivePage();
        }
    };
}

/* REGISTER SQL IMPORT PAGE */

pages["old-data-import"] = oldDataImportPage;

const mkbUtilitiesBeforeImport = pages.utilities;

pages.utilities = function() {

    mkbUtilitiesBeforeImport();

    $("page-content").insertAdjacentHTML(

        "beforeend", `

            <div class="actions">

                <button class="btn save"
                    data-page="old-data-import">

                    Import Old Software Data

                </button>

            </div>

        `
    );
};

/* =====================================
   MKB ACCOUNTING
   LEGACY LEDGER VERIFICATION
===================================== */

function legacyVerificationPage() {

    const old = db.legacyArchive;

    if (!old) {

        content("OLD DATA VERIFICATION", `

            <div class="panel">
                Import old software data first.
            </div>

            <button class="btn"
                data-page="old-data-import">
                Import Old Data
            </button>
        `);

        return;
    }

    const totals = {

        ton: 0,
        gross: 0,
        royalty: 0,
        fbr: 0,
        baloch: 0,
        jamadari: 0,
        saafi: 0,
        debit: 0,
        credit: 0
    };

    const issues = [];

    const accountIds = new Set(

        old.accounts.map(a =>
            String(a.ACID)
        )
    );

    for (const s of old.sales) {

        totals.ton += num(s.TotalQty);

        totals.gross += num(s.GrandTotal);

        totals.royalty += num(s.HRs);

        totals.fbr += num(s.GovRs);

        totals.baloch += num(s.BRs);

        totals.jamadari += num(s.JamadarRs);

        totals.saafi += num(s.Saafi);

        const calculated = round(

            num(s.GrandTotal) -

            num(s.HRs) -

            num(s.GovRs) -

            num(s.BRs) -

            num(s.JamadarRs)
        );

        if (
            Math.abs(
                calculated - num(s.Saafi)
            ) > 0.005
        ) {

            issues.push([

                "Sale " + s.TransID,

                "Saafi difference",

                round(
                    calculated - num(s.Saafi)
                )
            ]);
        }

        if (
            !accountIds.has(
                String(s.CustomerID)
            )
        ) {

            issues.push([

                "Sale " + s.TransID,

                "Customer account missing",

                ""
            ]);
        }
    }

    for (const r of old.cashDetails) {

        totals.debit += num(r.CBDDebit);

        totals.credit += num(r.CBDCredit);

        if (
            !accountIds.has(
                String(r.CBDAccountID)
            )
        ) {

            issues.push([

                "Cash " + r.CBTransID,

                "Account missing",

                ""
            ]);
        }
    }

    for (const b of old.cashBooks) {

        const date =
            String(b.CBDate).slice(0,10);

        const rows = old.cashDetails.filter(r =>

            String(r.CBDDate).slice(0,10)
                === date
        );

        const debit = round(

            rows.reduce(
                (sum,r) =>
                    sum + num(r.CBDDebit),0
            )
        );

        const credit = round(

            rows.reduce(
                (sum,r) =>
                    sum + num(r.CBDCredit),0
            )
        );

        const debitDifference = round(

            debit - num(b.CBTotalDebit)
        );

        const creditDifference = round(

            credit - num(b.CBTotalCredit)
        );

        if (debitDifference !== 0) {

            issues.push([

                date,
                "Cash debit difference",
                debitDifference
            ]);
        }

        if (creditDifference !== 0) {

            issues.push([

                date,
                "Cash credit difference",
                creditDifference
            ]);
        }
    }

    content("OLD DATA VERIFICATION", `

        <div class="actions">

            <button id="legacy-print">
                PDF / Print
            </button>

            <button data-page="utilities">
                Back
            </button>

        </div>

        <div id="report-result"></div>
    `);

    const rows = [

        ["Total Accounts", old.accounts.length],

        ["Dasti Accounts",
            old.accounts.filter(a =>
                a.ACType === "Dasti"
            ).length],

        ["Total Sales", old.sales.length],

        ["Total Ton", totals.ton],

        ["Gross Sale", money(totals.gross)],

        ["Royalty", money(totals.royalty)],

        ["FBR Tax", money(totals.fbr)],

        ["Balouch Tax", money(totals.baloch)],

        ["Jamadari", money(totals.jamadari)],

        ["Saafi", money(totals.saafi)],

        ["Cash Book Days",
            old.cashBooks.length],

        ["Cash Book Entries",
            old.cashDetails.length],

        ["Total Banam", money(totals.debit)],

        ["Total Jama", money(totals.credit)]
    ];

    showReport(`

        ${reportHeader(
            "OLD SOFTWARE VERIFICATION"
        )}

        ${table(
            ["Particulars","Total"],
            rows
        )}

        <h3>Reconciliation Checks</h3>

        ${issues.length ? table(

            ["Reference","Issue","Difference"],

            issues.map(r => r.map(esc))

        ) : `

            <p class="positive">
                Selected reconciliation checks passed.
            </p>

        `}

        <p>
            Verification only.
            No ledger entries have been posted.
        </p>
    `);

    $("legacy-print").onclick = () =>

        printCurrentReport(false);
}

pages["legacy-verification"] =
    legacyVerificationPage;

const mkbUtilitiesBeforeVerification =
    pages.utilities;

pages.utilities = function() {

    mkbUtilitiesBeforeVerification();

    $("page-content").insertAdjacentHTML(

        "beforeend", `

            <div class="actions">

                <button class="btn"
                    data-page="legacy-verification">

                    Verify Old Software Data

                </button>

            </div>
        `
    );
};

/* =====================================
   MKB ACCOUNTING
   HISTORICAL ACCOUNT IMPORT
===================================== */

function legacyAccountsImportPage() {

    const old = db.legacyArchive;

    if (!old) {

        content("IMPORT ACCOUNTS", `

            <p>Import SQL archive first.</p>

            <button data-page="old-data-import">
                Import Old Data
            </button>
        `);

        return;
    }

    const accounts = old.accounts.map(a => ({

        id: "sql-account-" + String(a.ACID),

        name: String(a.ACName || "").trim(),

        type: String(a.ACType || "").trim(),

        city: String(a.ACCityName || "").trim(),

        phone: String(a.ACPhone || "").trim(),

        opening: round(
            num(a.ACDebit) - num(a.ACCredit)
        ),

        remarks: "Imported from old SQL software",

        legacyId: String(a.ACID)
    }));

    const issues = [];
    const names = new Set();
    const ids = new Set();

    for (const a of accounts) {

        if (!a.name) {
            issues.push("Missing account name");
        }

        if (!accountTypes.includes(a.type)) {

            issues.push(
                "Unknown account type: " + a.type
            );
        }

        const name = a.name.toLowerCase();

        if (names.has(name)) {

            issues.push(
                "Duplicate name: " + a.name
            );
        }

        if (ids.has(a.id)) {

            issues.push(
                "Duplicate ID: " + a.id
            );
        }

        names.add(name);
        ids.add(a.id);
    }

    const existingNames = new Set(

        db.accounts.map(a =>
            a.name.trim().toLowerCase()
        )
    );

    const conflicts = accounts.filter(a =>

        existingNames.has(a.name.toLowerCase())
    );

    content("HISTORICAL ACCOUNTS IMPORT", `

        <div class="panel">

            <h3>Account Import Preview</h3>

            <p>Total Accounts: ${accounts.length}</p>

            <p>

                Dasti Accounts:

                ${accounts.filter(a =>
                    a.type === "Dasti"
                ).length}

            </p>

            <p>
                Existing Name Conflicts:
                ${conflicts.length}
            </p>

        </div>

        ${table(

            [
                "Sr.",
                "Account Name",
                "Type",
                "Opening Balance"
            ],

            accounts.map((a,i) => [

                i + 1,

                esc(a.name),

                esc(a.type),

                balance(a.opening)
            ])
        )}

        ${issues.map(issue => `

            <p class="negative">
                ${esc(issue)}
            </p>

        `).join("")}

        ${conflicts.map(a => `

            <p class="negative">

                Existing account:
                ${esc(a.name)}

            </p>

        `).join("")}

        <div class="actions">

            <button class="save"
                id="legacy-account-export"
                ${issues.length ? "disabled" : ""}>

                Export Account Preview

            </button>

            <button data-page="utilities">
                Back
            </button>

        </div>

        <p>
            Preview only. Existing accounts and
            ledger balances have not been changed.
        </p>
    `);

    $("legacy-account-export").onclick = () => {

        downloadCSV(

            "Historical-Accounts-Preview.csv",

            [
                "Original ID",
                "Account Name",
                "Account Type",
                "City",
                "Phone",
                "Opening Balance"
            ],

            accounts.map(a => [

                a.legacyId,
                a.name,
                a.type,
                a.city,
                a.phone,
                a.opening
            ])
        );
    };
}

pages["legacy-accounts-import"] =
    legacyAccountsImportPage;

const mkbUtilitiesBeforeAccounts =
    pages.utilities;

pages.utilities = function() {

    mkbUtilitiesBeforeAccounts();

    $("page-content").insertAdjacentHTML(

        "beforeend", `

            <div class="actions">

                <button class="btn"
                    data-page="legacy-accounts-import">

                    Historical Accounts Preview

                </button>

            </div>
        `
    );
};

/* DASTI ACCOUNT DASHBOARD */

if (!accountTypes.includes("Dasti")) {
    accountTypes.push("Dasti");
}

refreshDashboard = function() {

    let cash = 0;
    let receivable = 0;
    let payable = 0;

    for (const a of db.accounts) {

        const b = accountBalance(a.id);

        if (a.type === "Cash") {
            cash += b;
        }

        if (
            ["Customer", "Dasti", "Supplier"]
                .includes(a.type) && b > 0
        ) {
            receivable += b;
        }

        if (
            ["Customer", "Dasti", "Supplier", "Payable"]
                .includes(a.type) && b < 0
        ) {
            payable += Math.abs(b);
        }
    }

    $("cash-balance").innerHTML = balance(cash);

    $("receivable-balance").innerHTML =
        balance(receivable);

    $("payable-balance").innerHTML =
        balance(-payable);
};

refreshDashboard();
/* MKB - STEP 20: HISTORICAL DATA MIGRATION */

(() => {
    if (window.mkbMigration20) return;
    window.mkbMigration20 = true;

    const JOURNAL = "legacy-journal";

    const previousPostings = postings;
    const previousName = accountName;
    const previousValidate = validateBackup;
    const previousSaleForm = saleForm;
    const previousCashForm = cashForm;
    const previousDashboard = refreshDashboard;
    const previousUtilities = pages.utilities;
    const previousCashRecords = pages["cash-records"];

    accountName = id =>
        id === JOURNAL
            ? "Historical Journal"
            : previousName(id);

    postings = () =>
        previousPostings().filter(
            p => p.account !== JOURNAL
        );

    validateBackup = function(data) {
        for (const b of data.cash || []) {
            if (
                b.legacyDirect &&
                (
                    b.fund !== JOURNAL ||
                    !data.legacyArchive ||
                    !data.legacyMigration
                )
            ) {
                throw Error("Invalid historical cash book");
            }

            if (!b.legacyDirect && b.fund === JOURNAL) {
                throw Error("Invalid fund");
            }
        }

        return previousValidate({
            ...data,
            cash: data.cash.map(b =>
                b.legacyDirect
                    ? {...b, fund:"cash"}
                    : b
            )
        });
    };

    refreshDashboard = function() {
        previousDashboard();

        let receivable = 0;
        let payable = 0;

        for (const a of db.accounts) {
            if (a.type === "Dasti") {
                const b = accountBalance(a.id);

                if (b > 0) receivable += b;
                else payable += -b;
            }
        }

        const all = db.accounts.map(a => ({
            type:a.type,
            b:accountBalance(a.id)
        }));

        $("receivable-balance").innerHTML = balance(
            receivable +
            all.filter(a =>
                a.type === "Customer" && a.b > 0
            ).reduce((n,a)=>n+a.b,0)
        );

        $("payable-balance").innerHTML = balance(
            -payable +
            all.filter(a =>
                ["Customer","Supplier","Payable"]
                    .includes(a.type) && a.b < 0
            ).reduce((n,a)=>n+a.b,0)
        );

        if (getAccount("cash")?.openingUnverified) {
            $("cash-balance").innerHTML +=
                "<small style='display:block'>Opening not verified</small>";
        }
    };

    function convert(old) {
        const keys = [
            "accounts",
            "sales",
            "saleDetails",
            "cashBooks",
            "cashDetails"
        ];

        if (
            !old ||
            keys.some(k => !Array.isArray(old[k]))
        ) {
            throw Error("Incomplete original archive");
        }

        const d = initialData();
        const ids = new Map();

        const system = {
            "1":"royalty",
            "2":"fbr",
            "3":"baloch",
            "4":"jamadari",
            "5":"saafi",
            "6":"mcb",
            "28":"meezan"
        };

        const str = v =>
            String(v ?? "").trim().replace(/^NULL$/i,"");

        const n = v => {
            if (
                v === "" ||
                v == null ||
                !Number.isFinite(Number(v))
            ) {
                throw Error("Invalid original amount");
            }

            return Number(v);
        };

        const dt = v => String(v).slice(0,10);

        const sum = (r,k) =>
            round(r.reduce((t,x)=>t+n(x[k]),0));

        const accounts = old.accounts.map(a => {

            const legacyId = str(a.ACID);

            const id =
                system[legacyId] ||
                "sql-account-" + legacyId;

            if (!legacyId || ids.has(legacyId)) {
                throw Error("Duplicate account ID");
            }

            ids.set(legacyId,id);

            return {
                id,
                legacyId,
                legacyType:str(a.ACType),
                name:str(a.ACName),

                type:d.accounts.find(
                    x=>x.id===id
                )?.type || str(a.ACType),

                city:str(a.ACCityName),
                phone:str(a.ACPhone),

                opening:round(
                    n(a.ACCredit)-n(a.ACDebit)
                ),

                remarks:"Original SQL account"
            };
        });

        d.accounts = [
            ...accounts,
            ...d.accounts.filter(
                a=>!accounts.some(x=>x.id===a.id)
            )
        ];

        d.accounts.find(
            a=>a.id==="cash"
        ).openingUnverified = true;

        d.cities = [
            ...new Set(
                accounts.map(a=>a.city).filter(Boolean)
            )
        ].map((name,i)=>({
            id:"sql-city-"+i,
            name
        }));

        const itemNames = [
            ...new Set(
                old.saleDetails.map(
                    r=>str(r.ItemName)
                ).filter(Boolean)
            )
        ];

        if (itemNames.length) {
            d.items = itemNames.map((name,i)=>({
                id:i?"sql-item-"+i:"coal",
                name,
                rate:0
            }));
        }

        const saleIds = new Set();

        d.sales = old.sales.map(s=>{

            const id = str(s.TransID);
            const ton = n(s.TotalQty);
            const gross = n(s.GrandTotal);

            if (saleIds.has(id)) {
                throw Error("Duplicate sale");
            }

            saleIds.add(id);

            const rows = old.saleDetails.filter(
                r=>str(r.TransIDM)===id
            );

            if (
                rows.length &&
                (
                    sum(rows,"Amount")!==gross ||
                    sum(rows,"Qty")!==ton
                )
            ) {
                throw Error("Sale detail mismatch");
            }

            const a = {
                ton,
                gross,
                royalty:n(s.HRs),
                fbr:n(s.GovRs),
                baloch:n(s.BRs),
                jamadari:n(s.JamadarRs),
                saafi:n(s.Saafi)
            };

            if (
                round(
                    a.royalty +
                    a.fbr +
                    a.baloch +
                    a.jamadari +
                    a.saafi
                ) !== gross
            ) {
                throw Error("Sale total mismatch");
            }

            return {
                id:"sql-sale-"+id,
                transNo:n(id),
                date:dt(s.TransDate),

                customer:ids.get(
                    str(s.CustomerID)
                ),

                vehicle:str(s.VehicleNo),
                mine:str(s.MineNo),
                remarks:str(s.Remarks),

                rates:{
                    royalty:n(s.HPer),
                    fbr:n(s.GovPer),
                    baloch:n(s.BPer),
                    jamadari:n(s.JamadarPer)
                },

                items:rows.length
                    ? rows.map(r=>({
                        itemId:d.items.find(
                            x=>x.name===str(r.ItemName)
                        )?.id || "coal",

                        name:str(r.ItemName),
                        ton:n(r.Qty),
                        rate:n(r.Rate)
                    }))

                    : [{
                        itemId:d.items[0].id,
                        name:d.items[0].name,
                        ton,
                        rate:gross/ton
                    }],

                legacyAmounts:a,

                legacyPreviousBalance:
                    n(s.PreviousBalance),

                legacyDetailInferred:!rows.length
            };
        });

        if (
            old.saleDetails.some(
                r=>!saleIds.has(str(r.TransIDM))
            )
        ) {
            throw Error("Orphan sale detail");
        }

        const days = new Set();

        d.cash = [...old.cashBooks]
            .sort((a,b)=>
                dt(a.CBDate).localeCompare(dt(b.CBDate))
            )
            .map((h,i)=>{

                const date = dt(h.CBDate);

                if (days.has(date)) {
                    throw Error("Duplicate cash date");
                }

                days.add(date);

                const rows = old.cashDetails
                    .filter(r=>dt(r.CBDDate)===date)
                    .sort((a,b)=>
                        n(a.CBTransID)-n(b.CBTransID)
                    );

                if (
                    sum(rows,"CBDCredit")!==n(h.CBTotalCredit) ||
                    sum(rows,"CBDDebit")!==n(h.CBTotalDebit)
                ) {
                    throw Error("Cash total mismatch: "+date);
                }

                return {
                    id:"sql-cash-"+date,
                    transNo:i+1,
                    date,
                    fund:JOURNAL,
                    legacyDirect:true,
                    remarks:"Original daily journal",

                    legacyHeader:{
                        previous:n(h.CBPrvCash),
                        banam:n(h.CBTotalCredit),
                        jama:n(h.CBTotalDebit),
                        balance:n(h.CBBalance)
                    },

                    rows:rows.map(r=>({
                        account:ids.get(str(r.CBDAccountID)),
                        details:str(r.CBDDetail),
                        out:n(r.CBDCredit),
                        in:n(r.CBDDebit)
                    }))
                };
            });

        if (
            old.cashDetails.some(
                r=>!days.has(dt(r.CBDDate))
            )
        ) {
            throw Error("Orphan cash detail");
        }

        const checkpoints = d.sales.map(s=>{

            const opening = d.accounts.find(
                a=>a.id===s.customer
            )?.opening || 0;

            const sale = d.sales.filter(x=>
                x.customer===s.customer &&
                (
                    x.date<s.date ||
                    x.date===s.date &&
                    x.transNo<s.transNo
                )
            ).reduce(
                (t,x)=>t+x.legacyAmounts.gross,0
            );

            const cash = d.cash
                .filter(b=>b.date<s.date)
                .flatMap(b=>b.rows)
                .filter(r=>r.account===s.customer)
                .reduce(
                    (t,r)=>t+r.out-r.in,0
                );

            return {
                sale:s.transNo,

                difference:round(
                    opening +
                    sale +
                    cash -
                    s.legacyPreviousBalance
                )
            };
        });

        if (
            checkpoints.some(x=>x.difference!==0)
        ) {
            throw Error(
                "Customer balance verification failed"
            );
        }

        d.legacyArchive = JSON.parse(
            JSON.stringify(old)
        );

        d.legacyMigration = {
            format:"MKB-MIGRATION-v1",
            checkpoints,

            openingDifference:round(
                accounts.reduce(
                    (t,a)=>t+a.opening,0
                )
            ),

            journalDifference:round(
                d.cash.flatMap(
                    b=>b.rows
                ).reduce(
                    (t,r)=>t+r.out-r.in,0
                )
            )
        };

        validateBackup(d);

        return d;
    }

    function migrationPage() {

        if (db.legacyMigration) {

            content("HISTORICAL DATA", `

                <p class="positive">
                    Historical records active.
                </p>

                ${table(
                    ["Records","Count"],[
                        [
                            "Original accounts",
                            db.legacyArchive.accounts.length
                        ],
                        [
                            "Sales",
                            db.legacyArchive.sales.length
                        ],
                        [
                            "Cash days",
                            db.legacyArchive.cashBooks.length
                        ],
                        [
                            "Cash rows",
                            db.legacyArchive.cashDetails.length
                        ],
                        [
                            "Customer balances checked",
                            db.legacyMigration.checkpoints.length
                        ]
                    ]
                )}

                <p class="negative">
                    Opening cash and historical accounting
                    differences still need reconciliation.
                </p>

                <button data-page="legacy-cash-summary">
                    Historical Cash Book
                </button>

                <button data-page="ledger">
                    Account Ledger
                </button>

                <button data-page="backup">
                    Backup
                </button>

            `);

            return;
        }

        content("HISTORICAL DATA IMPORT", `

            <div class="panel">

                <p>
                    Select private SQL archive JSON,
                    or all five original CSV files.
                </p>

                <input id="migration-files"
                    type="file"
                    multiple
                    accept=".json,.csv">

                <button id="migration-preview">
                    Verify Original Data
                </button>

                ${db.legacyArchive
                    ? '<button id="migration-existing">Use Saved Original Archive</button>'
                    : ""
                }

            </div>

            <div id="migration-result"></div>

            <button id="migration-save"
                class="save" disabled>
                Activate Historical Data
            </button>

        `);

        let candidate = null;

        function preview(old) {

            candidate = null;

            $("migration-save").disabled = true;

            try {

                candidate = convert(old);

                $("migration-result").innerHTML =
                    table(
                        ["Record","Count"],[
                            ["Original accounts",old.accounts.length],
                            ["Sales",old.sales.length],
                            ["Cash days",old.cashBooks.length],
                            ["Cash entries",old.cashDetails.length],

                            [
                                "Customer balances verified",
                                candidate.legacyMigration.checkpoints.length
                            ],

                            [
                                "Reconstructed item details",
                                candidate.sales.filter(
                                    s=>s.legacyDetailInferred
                                ).length
                            ],

                            [
                                "Opening difference",
                                balance(
                                    candidate.legacyMigration.openingDifference
                                )
                            ],

                            [
                                "Journal difference",
                                balance(
                                    candidate.legacyMigration.journalDifference
                                )
                            ]
                        ]
                    ) +
                    "<p>Original journal rows preserved. Opening cash is unverified.</p>";

                $("migration-save").disabled = false;

            } catch(e) {

                $("migration-result").textContent =
                    e.message;
            }
        }

        function csv(text) {

            const rows = [];

            let row = [];
            let v = "";
            let q = false;

            for (let i=0; i<text.length; i++) {

                const c = text[i];

                if (c === '"') {

                    if (q && text[i+1] === '"') {
                        v += '"';
                        i++;
                    } else {
                        q = !q;
                    }

                } else if (!q && c === ",") {

                    row.push(v);
                    v = "";

                } else if (
                    !q &&
                    (c === "\n" || c === "\r")
                ) {

                    if (
                        c === "\r" &&
                        text[i+1] === "\n"
                    ) {
                        i++;
                    }

                    row.push(v);

                    if (row.some(Boolean)) {
                        rows.push(row);
                    }

                    row = [];
                    v = "";

                } else {

                    v += c;
                }
            }

            if (q) {
                throw Error("Unclosed CSV quote");
            }

            row.push(v);

            if (row.some(Boolean)) {
                rows.push(row);
            }

            if (!rows.length) {
                throw Error("Empty CSV file");
            }

            const headers = rows.shift().map(
                x=>x.replace(/^\uFEFF/,"").trim()
            );

            return rows.map(r=>{

                if (r.length !== headers.length) {
                    throw Error("CSV columns do not match");
                }

                return Object.fromEntries(
                    headers.map((h,i)=>[h,r[i]])
                );
            });
        }

        $("migration-preview").onclick = async()=>{

            try {

                candidate = null;

                $("migration-save").disabled = true;

                const files = [
                    ...$("migration-files").files
                ];

                if (
                    files.length === 1 &&
                    files[0].name.toLowerCase().endsWith(".json")
                ) {

                    const parsed = JSON.parse(
                        await files[0].text()
                    );

                    preview(parsed.legacyArchive);

                    return;
                }

                if (files.length !== 5) {
                    throw Error(
                        "Select all five original CSV files"
                    );
                }

                const old = {};

                for (const f of files) {

                    const rows = csv(await f.text());
                    const h = rows[0] || {};

                    const key =
                        "ACID" in h ? "accounts" :
                        "TransIDM" in h ? "saleDetails" :
                        "TransID" in h ? "sales" :
                        "CBDAccountID" in h ? "cashDetails" :
                        "CBDate" in h ? "cashBooks" : "";

                    if (!key || old[key]) {
                        throw Error(
                            "Invalid or duplicate CSV: "+f.name
                        );
                    }

                    old[key] = rows;
                }

                preview(old);

            } catch(e) {

                $("migration-result").textContent =
                    e.message;
            }
        };

        if ($("migration-existing")) {

            $("migration-existing").onclick =
                ()=>preview(db.legacyArchive);
        }

        $("migration-save").onclick = ()=>{

            if (!candidate) return;

            const original = initialData();

            if (
                db.sales.length ||
                db.cash.length ||
                db.accounts.length !== original.accounts.length ||

                original.accounts.some(a=>
                    !db.accounts.some(x=>
                        x.id===a.id &&
                        x.name===a.name &&
                        x.type===a.type &&
                        x.opening===0 &&
                        !x.city &&
                        !x.phone &&
                        !x.remarks
                    )
                )
            ) {
                alert(
                    "Existing data detected. Import blocked for safety."
                );

                return;
            }

            if (!confirm(
                "Activate verified original accounting records?"
            )) return;

            downloadBackup(
                db,
                "MKB-Before-Migration"
            );

            if (!confirm(
                "Confirm safety backup downloaded. Continue?"
            )) return;

            candidate.rates = {...db.rates};

            if (db.partners) {
                candidate.partners = db.partners;
            }

            candidate.history = [...db.history];

            if (
                changeData(
                    "Historical Data Activated",
                    ()=>{
                        db = candidate;
                    }
                )
            ) {
                migrationPage();
            }
        };
    }

    saleForm = function(id="") {

        const s = db.sales.find(x=>x.id===id);

        if (!s?.legacyAmounts) {
            return previousSaleForm(id);
        }

        const c = saleCalc(s);

        content(
            "HISTORICAL SALE",

            table(
                ["Details","Original value"],[
                    ["Date",esc(reportDate(s.date))],
                    ["Customer",esc(accountName(s.customer))],
                    ["Ton",c.ton],
                    ["Sale",money(c.gross)],

                    ...Object.keys(taxNames).map(k=>[
                        esc(taxNames[k]),
                        money(c.taxes[k])
                    ]),

                    ["Saafi",balance(c.saafi)],

                    [
                        "Previous balance",
                        balance(s.legacyPreviousBalance)
                    ]
                ]
            ) +

            "<p>Original sale is read-only. New entries remain editable.</p>" +

            "<button data-page='sale-records'>Back</button>"
        );
    };

    function cashView(b) {

        const h = b.legacyHeader;

        content("HISTORICAL DAILY CASH BOOK", `

            <div class="actions">

                <button id="old-print">
                    PDF / Print
                </button>

                <button data-page="legacy-cash-summary">
                    Back
                </button>

            </div>

            <div id="report-result"></div>

        `);

        showReport(

            reportHeader(
                "HISTORICAL DAILY CASH BOOK",
                reportDate(b.date)
            ) +

            table(
                ["Account","Details","Banam","Jama"],

                b.rows.map(r=>[
                    esc(accountName(r.account)),
                    esc(r.details),
                    r.out?money(r.out):"",
                    r.in?money(r.in):""
                ])
            ) +

            table(
                ["Original day summary","Amount"],[
                    ["Previous",balance(h.previous)],
                    ["Banam",money(h.banam)],
                    ["Jama",money(h.jama)],
                    ["Day balance",balance(h.balance)]
                ]
            ) +

            "<p>Original record, not a verified cash-in-hand balance.</p>"
        );

        $("old-print").onclick =
            ()=>printCurrentReport();
    }

    cashForm = function(id="") {

        const b = db.cash.find(x=>x.id===id);

        return b?.legacyDirect
            ? cashView(b)
            : previousCashForm(id);
    };

    pages["legacy-cash-summary"] = ()=>{

        const books = db.cash.filter(
            b=>b.legacyDirect
        );

        content(
            "HISTORICAL CASH BOOK",

            table(
                [
                    "Date",
                    "Banam",
                    "Jama",
                    "Day Balance",
                    "View"
                ],

                books.map(b=>[
                    esc(reportDate(b.date)),
                    money(b.legacyHeader.banam),
                    money(b.legacyHeader.jama),
                    balance(b.legacyHeader.balance),

                    `<button data-edit-cash="${esc(b.id)}">
                        Open
                    </button>`
                ])
            ) +

            "<p>Original daily balances are not continuous cash-in-hand balances.</p>"
        );
    };

    pages["legacy-accounts-import"] = migrationPage;

    pages["historical-migration"] = migrationPage;

    pages.utilities = function() {

        previousUtilities();

        $("page-content").insertAdjacentHTML(
            "afterbegin",

            `<div class="actions">

                <button class="save"
                    data-page="historical-migration">

                    Historical Data Migration

                </button>

            </div>`
        );
    };

    pages["cash-records"] = function() {

        previousCashRecords();

        if (db.legacyMigration) {

            $("page-content").insertAdjacentHTML(
                "afterbegin",

                `<button data-page="legacy-cash-summary">
                    Historical Daily Cash Book
                </button>`
            );
        }
    };

    homePage();

})();
/* MKB - TAX ACCOUNT LEDGER REPORTS */

(() => {

    const titles = {
        royalty:"ROYALTY TAX REPORT",
        fbr:"FBR TAX REPORT",
        baloch:"BALOUCH TAX REPORT",
        jamadari:"JAMADARI REPORT"
    };

    const dateText = date =>
        date
            ? date.split("-").reverse().join("-")
            : "";

    const previousDate = date => {

        if (!date) return "";

        const d = new Date(date + "T00:00:00Z");

        d.setUTCDate(d.getUTCDate() - 1);

        return dateText(
            d.toISOString().slice(0,10)
        );
    };

    function taxLedger(kind) {

        const title = titles[kind];

        content(title, `

            <div class="form-grid">

                <div>
                    <label>Date From</label>
                    <input type="date" id="tl-from"
                        value="${today().slice(0,7)}-01">
                </div>

                <div>
                    <label>Date To</label>
                    <input type="date" id="tl-to"
                        value="${today()}">
                </div>

            </div>

            <div class="actions">

                <button class="save" id="tl-view">
                    View
                </button>

                <button id="tl-print">
                    PDF / Print
                </button>

                <button id="tl-export">
                    Excel Export
                </button>

            </div>

            <div id="report-result"></div>

        `);

        const headers = [
            "Date",
            "Ton",
            "Detail",
            "Banam",
            "Jama",
            "Balance"
        ];

        let exportRows = [];

        function generate() {

            const from = $("tl-from").value;
            const to = $("tl-to").value;

            if (from && to && from > to) {
                alert("Check date range");
                return false;
            }

            const account = getAccount(kind);

            if (!account) {
                alert("Tax account not found");
                return false;
            }

            const entries = postings().filter(
                p => p.account === kind
            ).filter(
                p => p.debit || p.credit
            );

            const sales = new Map(
                db.sales.map(s => [s.id,s])
            );

            const cash = new Map(
                db.cash.map(b => [b.id,b])
            );

            let opening = num(account.opening);

            for (const p of entries) {

                if (from && p.date < from) {

                    opening += p.debit - p.credit;
                }
            }

            opening = round(opening);

            let running = opening;
            let totalTon = 0;
            let totalBanam = 0;
            let totalJama = 0;

            const rows = [[

                previousDate(from),

                0,

                "<strong>Previous Balance</strong>",

                0,

                0,

                balance(opening)

            ]];

            exportRows = [[

                previousDate(from),
                0,
                "Previous Balance",
                0,
                0,
                opening

            ]];

            for (const p of entries) {

                if (from && p.date < from) continue;

                if (to && p.date > to) continue;

                const sale = sales.get(p.source);

                const book = cash.get(p.source);

                const ton = sale
                    ? saleCalc(sale).ton
                    : 0;

                const detail = sale

                    ? sale.vehicle ||
                      "Sale " + sale.transNo

                    : (
                        p.debit > 0
                            ? "Tax Payment"
                            : "Tax Adjustment"
                      ) +

                      (
                        book
                            ? " - CB " + book.transNo
                            : ""
                      );

                totalTon += ton;

                totalBanam += p.debit;

                totalJama += p.credit;

                running = round(

                    running +
                    p.debit -
                    p.credit
                );

                rows.push([

                    esc(dateText(p.date)),

                    Number(ton.toFixed(3)),

                    esc(detail),

                    money(p.debit),

                    money(p.credit),

                    balance(running)

                ]);

                exportRows.push([

                    dateText(p.date),
                    ton,
                    detail,
                    p.debit,
                    p.credit,
                    running

                ]);
            }

            totalTon =
                Math.round(totalTon * 1000) / 1000;

            totalBanam = round(totalBanam);

            totalJama = round(totalJama);

            exportRows.push([

                "TOTAL",
                totalTon,
                "",
                totalBanam,
                totalJama,
                running

            ]);

            showReport(`

                <style>

                    .mkb-tax-sheet {
                        max-width:850px;
                        margin:12px auto;
                        padding:16px;
                        box-sizing:border-box;
                        background:#fff;
                        color:#14253d;
                        border:1px solid #b7c2d0;
                    }

                    .mkb-tax-head {
                        text-align:center;
                        border:2px solid #193b60;
                        padding:9px;
                        margin-bottom:12px;
                    }

                    .mkb-tax-head h2,
                    .mkb-tax-head h3 {
                        margin:3px 0;
                        color:#193b60;
                    }

                    .mkb-tax-period {
                        text-align:right;
                        line-height:1.6;
                        margin-bottom:10px;
                    }

                    .mkb-tax-sheet table {
                        width:100%;
                        border-collapse:collapse;
                        min-width:540px;
                    }

                    .mkb-tax-sheet th,
                    .mkb-tax-sheet td {
                        border:1px solid #9eabb9;
                        padding:6px 8px;
                        font-size:13px;
                        text-align:right;
                        white-space:nowrap;
                    }

                    .mkb-tax-sheet th {
                        background:#193b60;
                        color:white;
                        font-weight:600;
                    }

                    .mkb-tax-sheet th:nth-child(3),
                    .mkb-tax-sheet td:nth-child(3) {
                        text-align:left;
                    }

                    .mkb-tax-sheet tfoot td {
                        background:#e5ebf2;
                        font-weight:bold;
                    }

                    @media(max-width:600px) {

                        .mkb-tax-sheet {
                            padding:8px;
                        }

                        .mkb-tax-sheet th,
                        .mkb-tax-sheet td {
                            font-size:13px;
                        }
                    }

                    @media print {

                        .mkb-tax-sheet {
                            width:100%;
                            max-width:none;
                            border:none;
                            padding:0;
                            margin:0;
                        }

                        .mkb-tax-sheet table {
                            min-width:0!important;
                        }

                        .mkb-tax-sheet th,
                        .mkb-tax-sheet td {
                            font-size:10pt;
                            white-space:normal;
                        }

                        .mkb-tax-sheet thead {
                            display:table-header-group;
                        }
                    }

                </style>

                <div class="mkb-tax-sheet">

                    <div class="mkb-tax-head">

                        <h2>MKB</h2>

                        <div>
                            MANZOOR KHAN AND BROTHER'S
                        </div>

                        <h3>${esc(title)}</h3>

                    </div>

                    <div class="mkb-tax-period">

                        <strong>Date From:</strong>

                        ${esc(
                            dateText(from) || "Beginning"
                        )}

                        <br>

                        <strong>Date To:</strong>

                        ${esc(
                            dateText(to) || "All dates"
                        )}

                    </div>

                    ${table(headers,rows,`

                        <tr>

                            <td>TOTAL</td>

                            <td>${totalTon}</td>

                            <td></td>

                            <td>
                                ${money(totalBanam)}
                            </td>

                            <td>
                                ${money(totalJama)}
                            </td>

                            <td>
                                ${balance(running)}
                            </td>

                        </tr>

                    `)}

                </div>

            `);

            return true;
        }

        $("tl-view").onclick = generate;

        $("tl-from").onchange = generate;

        $("tl-to").onchange = generate;

        $("tl-print").onclick = () => {

            if (generate()) {

                printCurrentReport();
            }
        };

        $("tl-export").onclick = () => {

            if (generate()) {

                downloadCSV(

                    kind+"-ledger-"+today()+".csv",

                    headers,

                    exportRows
                );
            }
        };

        generate();
    }

    Object.keys(titles).forEach(kind => {

        pages[kind] = () => taxLedger(kind);
    });

})();
/* MKB - MONTHLY COAL MINE INCOME STATEMENT */

(() => {

    function mineProfit(from,to) {

        const accounts = db.accounts;

        const findCost = (legacyId,name) =>
            accounts.find(a =>
                a.id===legacyId &&
                a.type==="Expense"
            ) ||
            accounts.find(a =>
                a.type==="Expense" &&
                a.name.trim().toUpperCase()===name
            );

        const office = findCost(
            "sql-account-7","OFFICE KHARCHA"
        );

        const site = findCost(
            "sql-account-8","SITE KHARCHA"
        );

        if (!office || !site || office.id===site.id) {
            throw Error(
                "OFFICE KHARCHA or SITE KHARCHA expense account missing."
            );
        }

        const inPeriod = x =>
            (!from || x.date>=from) &&
            (!to || x.date<=to);

        const sales = db.sales.filter(inPeriod);

        const totals = {
            ton:0,
            revenue:0,
            royalty:0,
            fbr:0,
            baloch:0,
            jamadari:0
        };

        for (const s of sales) {

            const c = saleCalc(s);

            totals.ton += c.ton;

            totals.revenue += c.gross;

            for (const k of Object.keys(taxNames)) {
                totals[k] += num(c.taxes[k]);
            }
        }

        for (const k of Object.keys(totals)) {
            totals[k] = round(totals[k]);
        }

        const tax = round(
            totals.royalty +
            totals.fbr +
            totals.baloch +
            totals.jamadari
        );

        const gross = round(
            totals.revenue-tax
        );

        const entries = postings().filter(inPeriod);

        const cost = id => round(
            entries.filter(p=>p.account===id)
                .reduce(
                    (sum,p)=>sum+p.debit-p.credit,0
                )
        );

        const officeExpense = cost(office.id);

        const siteExpense = cost(site.id);

        const expenses = round(
            officeExpense+siteExpense
        );

        const net = round(gross-expenses);

        return {
            ...totals,
            tax,
            gross,
            officeExpense,
            siteExpense,
            expenses,
            net
        };
    }

   profitCalculation = function(from="",to="") {

    const p = mineProfit(from,to);

    return {
        income:[
            {
                name:"Gross Profit",
                amount:p.gross
            }
        ],

        expenses:[
            {
                name:"Office Kharcha",
                amount:p.officeExpense
            },
            {
                name:"Site Kharcha",
                amount:p.siteExpense
            }
        ],

        totalIncome:p.gross,
        totalExpense:p.expenses,
        netProfit:p.net
    };
};

const previousSharingPage = pages["profit-sharing"];

pages["profit-sharing"] = function() {

    try {
        mineProfit("","");
    } catch(e) {
        content(
            "PARTNER PROFIT SHARING",
            "<p class='negative'>"+
            esc(e.message)+"</p>"
        );
        return;
    }

    previousSharingPage();
};

pages["profit-loss"] = function() {

        content("MONTHLY PROFIT REPORT", `

            <div class="form-grid">

                <div>
                    <label>Date From</label>

                    <input id="mp-from" type="date"
                        value="${today().slice(0,7)}-01">
                </div>

                <div>
                    <label>Date To</label>

                    <input id="mp-to" type="date"
                        value="${today()}">
                </div>

            </div>

            <div class="actions">

                <button class="save" id="mp-view">
                    View Report
                </button>

                <button id="mp-print">
                    PDF / Print
                </button>

                <button id="mp-excel">
                    Excel Export
                </button>

            </div>

            <div id="report-result"></div>

        `);

        let exportRows = [];

        const dateText = d =>
            d ? d.split("-").reverse().join("-") : "";

        const rs = v => "Rs. "+money(v);

        const line = (name,v) => `

            <tr>
                <td>${esc(name)}</td>
                <td>${rs(v)}</td>
            </tr>

        `;

        const totalLine = (name,v) => `

            <tr class="mp-total">
                <td>${esc(name)}</td>
                <td>${rs(v)}</td>
            </tr>

        `;

        const section = (name,rows) => `

            <div class="mp-section">

                <h3>${esc(name)}</h3>

                <table>

                    <thead>
                        <tr>
                            <th>DESCRIPTION</th>
                            <th>AMOUNT (RS.)</th>
                        </tr>
                    </thead>

                    <tbody>${rows}</tbody>

                </table>

            </div>

        `;

        function generate() {

            const from = $("mp-from").value;

            const to = $("mp-to").value;

            if (!from || !to || from>to) {

                alert("Select a valid date range");

                return false;
            }

            let p;

            try {

                p = mineProfit(from,to);

            } catch(e) {

                showReport(
                    '<p class="negative">'+
                    esc(e.message)+'</p>'
                );

                return false;
            }

            exportRows = [
                ["Date From",dateText(from)],
                ["Date To",dateText(to)],
                ["TOTAL COAL SALES",""],
                ["Total Coal Tons Sold",p.ton],
                ["Total Sales Revenue",p.revenue],
                ["TAXES & GOVERNMENT DEDUCTIONS",""],
                ["Royalty Tax",p.royalty],
                ["F.B.R Tax",p.fbr],
                ["Baloch Tax",p.baloch],
                ["Jamadari Deduction",p.jamadari],
                ["Total Taxes & Deductions",p.tax],
                ["Gross Profit",p.gross],
                ["OPERATIONAL & MINE SITE EXPENSES",""],
                ["Hyderabad Head Office Expenses",p.officeExpense],
                ["Lakhra Mine Site Operational Expenses",p.siteExpense],
                ["Total Operational Expenses",p.expenses],
                ["Net Profit / Loss",p.net]
            ];

            showReport(`

                <style>

                    .mp-sheet {
                        max-width:840px;
                        margin:12px auto;
                        padding:20px;
                        border:1px solid #c9d2dc;
                        background:white;
                        color:#14243b;
                        box-sizing:border-box;
                    }

                    .mp-title {
                        background:#14243b;
                        color:white;
                        text-align:center;
                        padding:12px;
                        font-size:20px;
                        font-weight:700;
                    }

                    .mp-sub {
                        text-align:center;
                        font-weight:700;
                        font-size:16px;
                        margin:8px 0;
                    }

                    .mp-period {
                        display:flex;
                        justify-content:space-between;
                        gap:12px;
                        font-size:13px;
                        font-weight:600;
                        margin:10px 0 16px;
                    }

                    .mp-section {
                        margin:0 0 16px;
                        break-inside:avoid;
                    }

                    .mp-section h3 {
                        background:#193b60;
                        color:#fff;
                        text-align:center;
                        padding:7px;
                        margin:0;
                        font-size:14px;
                    }

                    .mp-sheet table {
                        width:100%;
                        border-collapse:collapse;
                        min-width:0!important;
                    }

                    .mp-sheet th,
                    .mp-sheet td {
                        border-bottom:1px solid #b9c5d2;
                        padding:5px 9px;
                        font-size:13px;
                        text-align:left;
                    }

                    .mp-sheet th {
                        background:#e5ebf3;
                        color:#14243b;
                        font-size:11px;
                    }

                    .mp-sheet td:last-child,
                    .mp-sheet th:last-child {
                        text-align:right;
                        white-space:nowrap;
                    }

                    .mp-total td {
                        background:#e5ebf3;
                        font-weight:700;
                    }

                    .mp-gross,
                    .mp-net {
                        display:flex;
                        justify-content:space-between;
                        gap:10px;
                        padding:12px 10px;
                        font-weight:700;
                        margin:0 0 16px;
                    }

                    .mp-gross {
                        background:#193b60;
                        color:white;
                    }

                    .mp-net {
                        background:#e3f2e8;
                        border-top:2px solid #193b60;
                        border-bottom:2px solid #193b60;
                    }

                    .mp-sign {
                        display:grid;
                        grid-template-columns:repeat(3,1fr);
                        gap:12px;
                        text-align:center;
                        margin:32px 0 0;
                        font-size:11px;
                    }

                    .mp-sign div {
                        border-top:1px solid #193b60;
                        padding-top:5px;
                    }

                    @media(max-width:600px) {

                        .mp-sheet {
                            padding:10px;
                        }

                        .mp-title {
                            font-size:16px;
                        }

                        .mp-section h3 {
                            font-size:12px;
                        }

                        .mp-sheet td {
                            font-size:12px;
                            padding:5px 6px;
                        }
                    }

                    @media print {

                        .mp-sheet {
                            max-width:none;
                            width:100%;
                            margin:0;
                            padding:0;
                            border:none;
                        }

                        .mp-sheet table {
                            font-size:10pt!important;
                        }

                        .mp-sheet,
                        .mp-sheet * {
                            print-color-adjust:exact;
                            -webkit-print-color-adjust:exact;
                        }

                        .mp-section,
                        .mp-gross,
                        .mp-net,
                        .mp-sign {
                            break-inside:avoid;
                        }
                    }

                </style>

                <div class="mp-sheet">

                    <div class="mp-title">
                        MANZOOR KHAN COAL MINE LAKHRA
                    </div>

                    <div class="mp-sub">
                        INCOME STATEMENT (PROFIT &amp; LOSS)
                    </div>

                    <div class="mp-period">

                        <span>From: ${esc(dateText(from))}</span>

                        <span>To: ${esc(dateText(to))}</span>

                    </div>

                    ${section(
                        "TOTAL COAL SALES",

                        '<tr><td>TOTAL COAL TONS SOLD</td><td>'+
                        p.ton+'</td></tr>'+

                        line("TOTAL SALES REVENUE (PKR)",p.revenue)
                    )}

                    ${section(
                        "TAXES & GOVERNMENT DEDUCTIONS",

                        line("Royalty Tax",p.royalty)+
                        line("F.B.R Tax",p.fbr)+
                        line("Baloch Tax",p.baloch)+
                        line("Jamadari Deduction",p.jamadari)+

                        totalLine(
                            "TOTAL TAXES & DEDUCTIONS",p.tax
                        )
                    )}

                    <div class="mp-gross">

                        <span>GROSS PROFIT</span>

                        <span>${rs(p.gross)}</span>

                    </div>

                    ${section(
                        "OPERATIONAL & MINE SITE EXPENSES",

                        line(
                            "Hyderabad Head Office Expenses",
                            p.officeExpense
                        )+

                        line(
                            "Lakhra Mine Site Operational Expenses",
                            p.siteExpense
                        )+

                        totalLine(
                            "TOTAL OPERATIONAL EXPENSES",
                            p.expenses
                        )
                    )}

                    <div class="mp-net">

                        <span>
                            ${p.net>=0?"NET PROFIT":"NET LOSS"}
                        </span>

                        <span>${balance(p.net)}</span>

                    </div>

                    <div class="mp-sign">

                        <div>Prepared By</div>

                        <div>Mine Site Manager</div>

                        <div>Managing Director</div>

                    </div>

                </div>

            `);

            return true;
        }

        $("mp-view").onclick = generate;

        $("mp-from").onchange = generate;

        $("mp-to").onchange = generate;

        $("mp-print").onclick = () => {

            if (generate()) {
                printCurrentReport(false);
            }
        };

        $("mp-excel").onclick = () => {

            if (generate()) {

                downloadCSV(
                    "Mine-Profit-"+today()+".csv",
                    ["Description","Amount"],
                    exportRows
                );
            }
        };

        generate();
    };

})();
/* MKB - MONTHLY BALANCE SHEET */

(() => {

    function monthlyStatement(from,to) {

        const assets = [];
        const receivables = [];
        const payables = [];
        const capital = [];
        const unclassified = [];

        const office = db.accounts.find(a =>
            a.id==="sql-account-7" &&
            a.type==="Expense"
        ) || db.accounts.find(a =>
            a.type==="Expense" &&
            a.name.trim().toUpperCase()==="OFFICE KHARCHA"
        );

        const site = db.accounts.find(a =>
            a.id==="sql-account-8" &&
            a.type==="Expense"
        ) || db.accounts.find(a =>
            a.type==="Expense" &&
            a.name.trim().toUpperCase()==="SITE KHARCHA"
        );

        if (!office || !site || office.id===site.id) {
            throw Error("Office or Site Expense account missing");
        }

        const period = postings().filter(p =>
            p.date>=from && p.date<=to
        );

        const movement = id => round(
            period.filter(p=>p.account===id)
                .reduce(
                    (n,p)=>n+p.debit-p.credit,0
                )
        );

        const mineNet = round(

            db.sales.filter(s=>
                s.date>=from && s.date<=to
            ).reduce(
                (n,s)=>n+saleCalc(s).saafi,0
            )

            - movement(office.id)
            - movement(site.id)
        );

        let accumulated = 0;

        for (const a of db.accounts) {

            const b = accountBalance(a.id,to);

            const legacyCounterparty =
                a.type==="Expense" &&
                a.legacyType==="Expense" &&
                a.id!==office.id &&
                a.id!==site.id;

            if (
                a.type==="Income" ||
                (
                    a.type==="Expense" &&
                    !legacyCounterparty
                )
            ) {
                accumulated -= b;
                continue;
            }

            if (a.type==="Capital") {

                if (b) capital.push({
                    name:a.name,
                    amount:-b
                });

                continue;
            }

            if (a.type==="Other") {

                if (b) unclassified.push({
                    name:a.name,
                    amount:b
                });

                continue;
            }

            if (
                ["Cash","Bank"].includes(a.type) &&
                b>=0
            ) {

                assets.push({
                    name:a.name,
                    amount:b
                });

            } else if (b>0) {

                const list = a.type==="Asset"
                    ? assets : receivables;

                list.push({
                    name:a.name,
                    amount:b
                });

            } else if (b<0) {

                payables.push({
                    name:a.name,
                    amount:-b
                });
            }
        }

        accumulated = round(accumulated);

        const remaining = round(
            accumulated-mineNet
        );

        const partners = getPartners();

        const percent = partners.reduce(
            (n,p)=>n+num(p.percent),0
        );

        if (
            !partners.length ||
            Math.abs(percent-100)>.000001
        ) {
            throw Error("Partner shares must total 100%");
        }

        const cents = Math.round(mineNet*100);

        const sign = cents<0 ? -1:1;

        const alloc = partners.map((p,i)=>{

            const exact =
                Math.abs(cents)*num(p.percent)/100;

            return {
                i,
                name:p.name,
                percent:num(p.percent),
                cents:Math.floor(exact),
                fraction:exact-Math.floor(exact)
            };
        });

        let rest = Math.abs(cents) -
            alloc.reduce((n,a)=>n+a.cents,0);

        const ranked = [...alloc].sort((a,b)=>
            b.fraction-a.fraction || a.i-b.i
        );

        for (let i=0;i<rest;i++) {

            ranked[i%ranked.length].cents++;
        }

        const shares = alloc.map(a=>({
            name:a.name,
            percent:a.percent,
            amount:sign*a.cents/100
        }));

        const sum = list => round(
            list.reduce((n,a)=>n+a.amount,0)
        );

        const totalAssets = round(
            sum(assets)+sum(receivables)
        );

        const totalPayables = sum(payables);

        const totalEquity = round(
            sum(capital)+accumulated
        );

        const totalLE = round(
            totalPayables+totalEquity
        );

        return {
            assets,
            receivables,
            payables,
            capital,
            unclassified,
            shares,
            mineNet,
            remaining,
            accumulated,
            totalAssets,
            totalPayables,
            totalEquity,
            totalLE,

            difference:round(totalAssets-totalLE),

            unverifiedCash:
                !!getAccount("cash")?.openingUnverified
        };
    }

    pages["balance-sheet"] = function() {

        content("MONTHLY BALANCE SHEET", `

            <div class="form-grid">

                <div>
                    <label>Profit Period From</label>

                    <input id="mb-from" type="date"
                        value="${today().slice(0,7)}-01">
                </div>

                <div>
                    <label>Closing Date</label>

                    <input id="mb-to" type="date"
                        value="${today()}">
                </div>

            </div>

            <div class="actions">

                <button class="save" id="mb-view">
                    View Balance Sheet
                </button>

                <button id="mb-print">
                    PDF / Print
                </button>

                <button id="mb-export">
                    Excel Export
                </button>

            </div>

            <div id="report-result"></div>

        `);

        let raw = [];

        const dateText = d =>
            d ? d.split("-").reverse().join("-") : "";

        const moneyCell = a =>
            `<td>${balance(a)}</td>`;

        const line = (name,amount) => `

            <tr>
                <td>${esc(name)}</td>
                ${moneyCell(amount)}
            </tr>

        `;

        const boldLine = (name,amount) => `

            <tr class="mb-total">
                <td>${esc(name)}</td>
                ${moneyCell(amount)}
            </tr>

        `;

        const sum = list => round(
            list.reduce((n,a)=>n+a.amount,0)
        );

        const section = (title,rows) => `

            <div class="mb-section">

                <h3>${esc(title)}</h3>

                <table>

                    <thead>
                        <tr>
                            <th>NAME / DETAILS</th>
                            <th>AMOUNT (RS.)</th>
                        </tr>
                    </thead>

                    <tbody>${rows}</tbody>

                </table>

            </div>

        `;

        function generate() {

            const from = $("mb-from").value;

            const to = $("mb-to").value;

            if (!from || !to || from>to) {
                alert("Select valid dates");
                return false;
            }

            let p;

            try {
                p = monthlyStatement(from,to);
            } catch(e) {
                showReport(
                    '<p class="negative">'+
                    esc(e.message)+'</p>'
                );
                return false;
            }

            const verified =
                Math.abs(p.difference)<.005 &&
                !p.unclassified.length &&
                !p.unverifiedCash;

            const equityRows =

                p.capital.map(a=>
                    line(a.name,a.amount)
                ).join("") +

                p.shares.map(a=>
                    line(
                        a.name+" ("+a.percent+"%)",
                        a.amount
                    )
                ).join("") +

                boldLine(
                    "TOTAL PROPOSED PROFIT SHARE",
                    p.mineNet
                ) +

                (
                    p.remaining
                        ? line(
                            "Prior / other retained results",
                            p.remaining
                          )
                        : ""
                ) +

                boldLine(
                    "TOTAL EQUITY & CAPITAL",
                    p.totalEquity
                );

            raw = [

                ["Profit Period From",dateText(from)],
                ["Closing Date",dateText(to)],
                ["EQUITY & PARTNERS",""],

                ...p.capital.map(a=>[a.name,a.amount]),

                ...p.shares.map(a=>[
                    a.name+" ("+a.percent+"%)",
                    a.amount
                ]),

                ["Total proposed profit share",p.mineNet],
                ["Prior / other retained results",p.remaining],
                ["Total equity",p.totalEquity],

                ["MARKET CREDITORS / PAYABLES",""],

                ...p.payables.map(a=>[a.name,a.amount]),

                ["Total payables",p.totalPayables],
                ["TOTAL LIABILITIES & EQUITY",p.totalLE],

                ["CURRENT ASSETS",""],

                ...p.assets.map(a=>[a.name,a.amount]),

                ["Total current assets",sum(p.assets)],

                ["COAL RECEIVABLES / UDHAR",""],

                ...p.receivables.map(a=>[a.name,a.amount]),

                ["Total receivables",sum(p.receivables)],
                ["TOTAL ASSETS",p.totalAssets],

                ["BALANCE CHECK",p.difference],

                ["UNCLASSIFIED ACCOUNTS",""],

                ...p.unclassified.map(a=>[a.name,a.amount]),

                ["Status",verified?"Matched":"Needs review"],

                [
                    "Cash opening",
                    p.unverifiedCash?"Unverified":"As recorded"
                ]
            ];

            showReport(`

                <style>

                    .mb-sheet {
                        max-width:1180px;
                        margin:12px auto;
                        padding:14px;
                        background:#fff;
                        border:1px solid #c9d2dc;
                        color:#14243b;
                        box-sizing:border-box;
                    }

                    .mb-title {
                        background:#315f8a;
                        color:#fff!important;
                        padding:10px;
                        text-align:center;
                        font-size:18px;
                        font-weight:700;
                    }

                    .mb-period {
                        text-align:center;
                        font-weight:600;
                        margin:8px 0 14px;
                        font-size:13px;
                    }

                    .mb-columns {
                        display:grid;
                        grid-template-columns:repeat(2,minmax(0,1fr));
                        gap:14px;
                    }

                    .mb-side-title {
                        background:#315f8a;
                        color:#fff!important;
                        text-align:center;
                        padding:8px;
                        font-size:14px;
                        font-weight:700;
                    }

                    .mb-section h3 {
                        margin:9px 0 0;
                        background:#4079ad!important;
                        color:#fff!important;
                        padding:6px;
                        font-size:12px;
                        text-align:center;
                    }

                    .mb-sheet table {
                        width:100%;
                        min-width:0!important;
                        border-collapse:collapse;
                    }

                    .mb-sheet td,
                    .mb-sheet th {
                        font-size:12px;
                        padding:5px 6px;
                        border:1px solid #c4cfdb;
                        text-align:left;
                    }

                    .mb-sheet td:last-child,
                    .mb-sheet th:last-child {
                        text-align:right;
                        white-space:nowrap;
                    }

                    .mb-sheet th,
                    .mb-total td {
                        background:#e5eff8!important;
                        color:#193b60;
                        font-weight:700;
                    }

                    .mb-grand {
                        background:#315f8a;
                        color:#fff!important;
                        padding:9px;
                        display:flex;
                        justify-content:space-between;
                        gap:8px;
                        font-size:13px;
                        font-weight:700;
                        margin-top:9px;
                    }

                    .mb-check {
                        border:1px solid #c4cfdb;
                        margin-top:14px;
                        padding:10px;
                        font-size:13px;
                    }

                    .mb-note {
                        font-size:11px;
                        margin:10px 0;
                        color:#53657b;
                    }

                    .mb-sign {
                        display:grid;
                        grid-template-columns:repeat(3,1fr);
                        gap:16px;
                        font-size:11px;
                        text-align:center;
                        margin:25px 0 0;
                    }

                    .mb-sign div {
                        border-top:1px solid #315f8a;
                        padding:5px;
                    }

                    @media(max-width:750px) {

                        .mb-columns {
                            grid-template-columns:1fr;
                        }

                        .mb-sheet {
                            padding:8px;
                        }
                    }

                    @media print {

                        .mb-sheet {
                            max-width:none;
                            width:100%;
                            margin:0;
                            padding:0;
                            border:none;
                        }

                        .mb-columns {
                            grid-template-columns:
                                repeat(2,minmax(0,1fr));
                        }

                        .mb-sheet,
                        .mb-sheet * {
                            print-color-adjust:exact;
                            -webkit-print-color-adjust:exact;
                        }

                        .mb-sheet tr {
                            break-inside:avoid;
                        }

                        .mb-sheet thead {
                            display:table-header-group;
                        }
                    }

                </style>

                <div class="mb-sheet">

                    <div class="mb-title">

                        BALANCE SHEET –
                        MANZOOR KHAN COAL MINE LAKHRA

                    </div>

                    <div class="mb-period">

                        MONTHLY CLOSING |

                        ${esc(dateText(from))}

                        TO

                        ${esc(dateText(to))}

                    </div>

                    <div class="mb-columns">

                        <div>

                            <div class="mb-side-title">
                                LIABILITIES / EQUITY
                            </div>

                            ${section(
                                "EQUITY & PARTNERS",
                                equityRows
                            )}

                            ${section(
                                "MARKET CREDITORS / PAYABLES",

                                p.payables.map(a=>
                                    line(a.name,a.amount)
                                ).join("") +

                                boldLine(
                                    "TOTAL MARKET PAYABLES",
                                    p.totalPayables
                                )
                            )}

                            <div class="mb-grand">

                                <span>
                                    TOTAL LIABILITIES & EQUITY
                                </span>

                                <span>
                                    ${money(p.totalLE)}
                                </span>

                            </div>

                        </div>

                        <div>

                            <div class="mb-side-title">
                                ASSETS
                            </div>

                            ${section(
                                "CURRENT ASSETS",

                                p.assets.map(a=>
                                    line(a.name,a.amount)
                                ).join("") +

                                boldLine(
                                    "TOTAL CURRENT ASSETS",
                                    sum(p.assets)
                                )
                            )}

                            ${section(
                                "COAL RECEIVABLES / UDHAR",

                                p.receivables.map(a=>
                                    line(a.name,a.amount)
                                ).join("") +

                                boldLine(
                                    "TOTAL RECEIVABLES",
                                    sum(p.receivables)
                                )
                            )}

                            <div class="mb-grand">

                                <span>TOTAL ASSETS</span>

                                <span>
                                    ${money(p.totalAssets)}
                                </span>

                            </div>

                        </div>

                    </div>

                    <div class="mb-check">

                        <strong>BALANCE CHECK:</strong>

                        ${balance(p.difference)} —

                        <strong class="${
                            verified?"positive":"negative"
                        }">

                            ${
                                verified
                                    ?"MATCHED"
                                    :"NEEDS REVIEW"
                            }

                        </strong>

                        ${
                            p.unverifiedCash

                                ? '<p class="negative">Cash opening is unverified; recorded balance is provisional.</p>'

                                : ""
                        }

                    </div>

                    ${
                        p.unclassified.length

                        ? section(
                            "UNCLASSIFIED ACCOUNTS",

                            p.unclassified.map(a=>
                                line(a.name,a.amount)
                            ).join("")
                          )

                        : ""
                    }

                    <p class="mb-note">

                        Profit shares are proposed allocations,
                        included in equity once only.

                        Dasti balances follow their actual sign.

                        Original expense-type counterparty accounts
                        are shown by balance.

                        Office and site expenses remain profit
                        and loss accounts.

                        No balancing entry is posted.

                    </p>

                    <div class="mb-sign">

                        <div>Prepared By</div>

                        <div>Mine Site Manager</div>

                        <div>Managing Director</div>

                    </div>

                </div>

            `);

            return true;
        }

        $("mb-view").onclick = generate;

        $("mb-from").onchange = generate;

        $("mb-to").onchange = generate;

        $("mb-print").onclick = () => {

            if (generate()) {
                printCurrentReport(true);
            }
        };

        $("mb-export").onclick = () => {

            if (generate()) {

                downloadCSV(

                    "Monthly-Balance-Sheet-"+
                    $("mb-to").value+".csv",

                    ["Description","Amount"],

                    raw
                );
            }
        };

        generate();
    };

})();
/* MKB NEW - PRIVATE CLOUD SYNC */

(() => {
    if(window.mkbNewCloudSync)return;
    window.mkbNewCloudSync=true;

    const CONFIG = {
        apiKey:"AIzaSyCq75OxUNwUhwR5v4FO3sG9hgANcln2LAw",
        authDomain:"mkb-accounting.firebaseapp.com",
        projectId:"mkb-accounting",
        storageBucket:"mkb-accounting.firebasestorage.app",
        messagingSenderId:"812989024424",
        appId:"1:812989024424:web:7b85e2ded05a97700dda9d"
    };

    const OWNER = "35cJz73t1YadpSrZR90XONXSrZo2";
    const SDK = "https://www.gstatic.com/firebasejs/13.5.1/";
    const META = KEY+"_NEW_CLOUD_V1";
    const FORMAT = "MKB-NEW-SYNC-1";
    const PART = 120000;
    const LIMIT = 40;

    let auth, fs, A, F, init, user, unsubscribe;
    let busy=false, again=false, timer;
    let known=localStorage.getItem(KEY);
    let message="Local Mode";

    function showLocalTotals(){
        const area=$("cloud-totals");
        if(area)area.textContent="This device · "+db.sales.length+" sales · "+
            db.accounts.length+" accounts · "+db.cash.length+" Cash Books";
    }
    const status=text=>{
        showLocalTotals();
        message=text;
        if($("sync-status"))
            $("sync-status").textContent=text;
        if($("cloud-message"))
            $("cloud-message").textContent=text;
    };

    const readLocal=()=>
        localStorage.getItem(KEY) || JSON.stringify(db);

    const editing=()=>Boolean(
        document.querySelector("#page-content form")
    );

    const headRef=()=>
        F.doc(fs,"mkbAccountingNew",OWNER);

    const partRef=i=>
        F.doc(fs,"mkbAccountingNew",OWNER,"chunks",String(i));

    const hash=async text=>Array.from(
        new Uint8Array(await crypto.subtle.digest(
            "SHA-256",
            new TextEncoder().encode(text)
        ))
    ).map(b=>b.toString(16).padStart(2,"0")).join("");

    function marker(){
        try{
            const m=JSON.parse(
                localStorage.getItem(META)||"null"
            );
            return m?.uid===OWNER?m:null;
        }catch(e){return null;}
    }

    function mark(h){
        localStorage.setItem(META,JSON.stringify({
            uid:OWNER,
            rev:h.rev,
            hash:h.hash
        }));
    }

    function checkHead(h){
        if(!h || h.format!==FORMAT ||
            typeof h.rev!=="string" ||
            typeof h.hash!=="string" ||
            !Number.isInteger(h.count) ||
            h.count<1 || h.count>LIMIT)
            throw Error("Invalid cloud data header");
    }

    async function remoteHead(){
        const snap=await F.getDocFromServer(headRef());
        if(!snap.exists())return null;
        const h=snap.data();
        checkHead(h);
        return h;
    }

    function pristine(text){
        try{
            return JSON.stringify(JSON.parse(text))
                ===JSON.stringify(initialData());
        }catch(e){return false;}
    }

    function encode(text){
        const bytes=new TextEncoder().encode(text);
        const parts=[];

        for(let i=0;i<bytes.length;i+=PART){
            const piece=bytes.subarray(i,i+PART);
            let binary="";

            for(let j=0;j<piece.length;j+=8192)
                binary+=String.fromCharCode(
                    ...piece.subarray(j,j+8192)
                );

            parts.push(btoa(binary));
        }

        if(!parts.length || parts.length>LIMIT)
            throw Error("Cloud backup too large");

        return parts;
    }

    async function readCloud(h){
        checkHead(h);

        const parts=await Promise.all(
            Array.from({length:h.count},(_,i)=>
                F.getDocFromServer(partRef(i))
            )
        );

        const arrays=parts.map(s=>{
            if(!s.exists() || s.data().rev!==h.rev)
                throw Error("Cloud changed; please sync again");

            return Uint8Array.from(
                atob(s.data().data),
                c=>c.charCodeAt(0)
            );
        });

        const bytes=new Uint8Array(
            arrays.reduce((n,a)=>n+a.length,0)
        );

        let pos=0;

        for(const a of arrays){
            bytes.set(a,pos);
            pos+=a.length;
        }

        const text=new TextDecoder(
            "utf-8",{fatal:true}
        ).decode(bytes);

        if(await hash(text)!==h.hash)
            throw Error("Cloud backup verification failed");

        validateBackup(JSON.parse(text));

        return text;
    }

    async function writeCloud(expected,text,digest,review=null){
        validateBackup(JSON.parse(text));

        const parts=encode(text);

        const h={
            format:FORMAT,
            rev:crypto.randomUUID(),
            hash:digest,
            count:parts.length
        };

        await F.runTransaction(fs,async tx=>{
            const snap=await tx.get(headRef());
            const old=snap.exists()?snap.data():null;

            if(old)checkHead(old);

            if((old?.rev||null)!==expected)
                throw Error(
                    "Cloud changed; sync stopped to protect data"
                );

            if(review){
                check(sameRevision(old,review.head),"Cloud changed while merging. Review again.");
                review.guard();
            }
            for(let i=0;i<parts.length;i++)
                tx.set(partRef(i),{
                    rev:h.rev,
                    data:parts[i]
                });

            for(let i=parts.length;i<(old?.count||0);i++)
                tx.delete(partRef(i));

            tx.set(headRef(),{
                ...h,
                updatedAt:F.serverTimestamp()
            });
        });

        if(!review)mark(h);
        return h;
    }

    // Only offer a merge when this device already contains every cloud posting.
    // Never concatenate journals or guess whether a missing sale was deleted.
    const RECOVERY = KEY + "_SYNC_RECOVERY_V1";
    const check = (ok, reason) => {
        if (!ok) throw Error(reason);
    };

    function canonical(value) {
        if (!value || typeof value !== "object") return JSON.stringify(value);
        if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
        return "{" + Object.keys(value).sort().map(k =>
            JSON.stringify(k) + ":" + canonical(value[k])
        ).join(",") + "}";
    }

    const same = (a,b) => canonical(a) === canonical(b);

    function indexed(rows, name, key="id") {
        const map = new Map();
        for (const row of rows) {
            const id = row[key];
            check((key === "id" ? typeof id === "string" && id.trim() :
                Number.isSafeInteger(id) && id > 0) && !map.has(id),
                "Missing or duplicate " + name + " " + key);
            map.set(id,row);
        }
        return map;
    }

    function mergePlan(localText, cloudText) {
        const pc=JSON.parse(localText), cloud=JSON.parse(cloudText);
        validateBackup(pc);
        validateBackup(cloud);
        function settings({accounts,sales,cash,history,partners,...rest}) {
            return rest;
        }
        check(same(settings(pc),settings(cloud)),
            "Settings, master lists or the historical archive differ. Keep both backups.");
        check(!cloud.partners || !pc.partners || same(cloud.partners,pc.partners),
            "Partner lists differ. Keep both backups.");
        const ps=indexed(pc.sales,"local sale"), cs=indexed(cloud.sales,"cloud sale");
        indexed(pc.sales,"local sale","transNo");
        indexed(cloud.sales,"cloud sale","transNo");
        for(const [id,s] of cs) {
            check(same(ps.get(id),s),"Cloud sale #" + s.transNo +
                " is missing here or was edited. Review both backups.");
        }
        const extra=pc.sales.filter(s=>!cs.has(s.id));
        check(extra.length>0,"Open Review Sync on the PC with the additional sales.");
        const customers=new Set(extra.map(s=>s.customer));
        const pa=indexed(pc.accounts,"account"), ca=indexed(cloud.accounts,"cloud account");
        const accountChanges=[];
        const ph=indexed(pc.history,"history"), ch=indexed(cloud.history,"cloud history");
        for(const event of [...pc.history,...cloud.history]){
            check(typeof event.action==="string" && typeof event.date==="string" &&
                Number.isFinite(Date.parse(event.date)),"Invalid entry history.");
        }
        check(pc.history.some(h=>ch.has(h.id) && same(ch.get(h.id),h)),
            "No common entry history. Review both backups.");
        const localOnly=pc.history.filter(h=>!ch.has(h.id));
        const actions=new Set(localOnly.map(h=>h.action));
        check(localOnly.every(h=>/^(?:Sale (?:Created|Updated)|Cash Book Created|Account (?:Created|Updated)): /.test(h.action)),
            "Other PC changes require a manual review. Both copies are protected.");
        for (const s of extra) {
            check(!s.legacyAmounts && actions.has("Sale Created: "+s.transNo),
                "Cannot verify the origin of sale #"+s.transNo);
        }
        for(const [id,c] of ca) {
            const a=pa.get(id);
            check(a,"Cloud account missing from this device. Keep both backups.");
            if (same(a,c)) continue;
            check(c.type==="Expense" && a.type==="Customer" &&
                customers.has(id) && actions.has("Account Updated: "+a.name) &&
                same({...c,type:"Customer"},a),
                "Account information differs for "+c.name+". Review both backups.");
            accountChanges.push(a.name+" (Expense → Customer)");
        }
        for(const [id,a] of pa) if(!ca.has(id)) {
            check(a.type==="Customer" && customers.has(id) && a.opening===0 &&
                actions.has("Account Created: "+a.name),
                "Review the extra account "+a.name+" before merging.");
            accountChanges.push(a.name+" (new customer)");
        }

        // An independently re-entered cash book must have exactly one counterpart.
        // Keep the date, fund, row order, account IDs, both amounts and every
        // other field in the comparison except the two identifiers and row text.
        const signature=({id,transNo,rows,...book})=>canonical({
            ...book, rows:rows.map(({details,...r})=>r)
        });
        const pb=indexed(pc.cash,"cash book"), cb=indexed(cloud.cash,"cloud cash book");
        const pn=indexed(pc.cash,"cash book","transNo");
        indexed(cloud.cash,"cloud cash book","transNo");
        check(pb.size===cb.size,"Cash Book counts differ. Review both backups.");
        const candidates=new Map(), matched=new Set(), pairs=new Map();
        for (const b of pc.cash) {
            const key=signature(b);
            candidates.set(key,candidates.has(key)?null:b);
        }
        for (const b of cloud.cash) {
            const direct=pb.get(b.id);
            if(direct) {
                check(same(direct,b),"Cash Book #"+b.transNo+" was edited on one device.");
                matched.add(direct.id);
                continue;
            }
            const p=candidates.get(signature(b));
            check(p && !matched.has(p.id) && !cb.has(p.id) && pn.has(b.transNo) &&
                !p.legacyDirect && !b.legacyDirect &&
                actions.has("Cash Book Created: "+p.transNo) &&
                p.rows.every(row=>typeof row.details==="string") &&
                b.rows.every(row=>typeof row.details==="string"),
                "Cash Book entries differ or have more than one match on "+b.date+".");
            matched.add(p.id);
            pairs.set(b.transNo,{cloud:b,pc:p});
        }
        check(matched.size===pb.size,"Unmatched Cash Book entries. Keep both backups.");

        const linked=new Map();
        for(const [id,event] of ch) {
            if(ph.has(id)){
                check(same(ph.get(id),event),"Entry history differs for a shared record.");
                continue;
            }
            // A cloud-only delete, restore, correction, or other unexplained
            // operation must not be overridden by a superficially larger list.
            const found=/^Cash Book (Created|Updated): (\d+)$/.exec(event.action);
            const pair=found && pairs.get(Number(found[2]));
            check(pair,"Cloud has additional changes. Review both backups.");
            if(!linked.has(pair))linked.set(pair,[]);
            linked.get(pair).push(event);
        }
        for(const pair of pairs.values()) {
            const events=linked.get(pair);
            check(events && events.filter(e=>e.action.startsWith("Cash Book Created:")).length===1,
                "Cannot confirm the matching Cash Book history.");
            const b=pair.cloud;
            events.forEach((event,i)=>{
                let action="Cloud history only | "+event.action+" | "+b.date+
                    " | PC Cash Book #"+pair.pc.transNo;
                if(i===events.length-1)
                    action+=" | Cloud backup notes: "+b.rows.map(r=>r.details).join(" / ");
                pc.history.push({...event,action});
            });
        }
        pc.history.sort((a,b)=>a.date.localeCompare(b.date));
        if(!pc.partners && cloud.partners)pc.partners=cloud.partners;
        validateBackup(pc);
        const merged=JSON.stringify(pc);
        const sum=extra.reduce((t,s)=>{
            const c=saleCalc(s);
            t.ton+=c.ton;
            t.gross+=c.gross;
            return t;
        },{ton:0,gross:0});
        return {merged,extra,accountChanges,pairs:[...pairs.values()],
            from:cloud.sales.length,to:pc.sales.length,books:pc.cash.length,
            accounts:pc.accounts.length,ton:sum.ton,gross:sum.gross};
    }

    function requireOwner(){
        check(user?.uid===OWNER && auth?.currentUser?.uid===OWNER && navigator.onLine,
            "Sign in online with the MKB account.");
    }

    function currentCopy(raw) {
        return known===raw && localStorage.getItem(KEY)===raw && !editing();
    }

    function sameRevision(head,other) {
        return Boolean(head && other && head.rev===other.rev &&
            head.hash===other.hash && head.count===other.count);
    }

    function showSavedCopies() {
        const area=$("cloud-archive");
        if(!area)return;
        try{
            const saved=JSON.parse(localStorage.getItem(RECOVERY)||"null");
            if(!saved || saved.uid!==OWNER)return;
            area.innerHTML=`<details><summary>Backups before the last merge on this device</summary>
                <div class="actions">
                    <button id="archive-pc">Save PC backup</button>
                    <button id="archive-cloud">Save cloud backup</button>
                </div></details>`;
            for(const side of ["pc","cloud"]) {
                $("archive-"+side).onclick=()=>{
                    const data=JSON.parse(saved[side]);
                    validateBackup(data);
                    downloadBackup(data,"MKB-Before-Merge-"+side);
                };
            }
        }catch(e){area.textContent="Backup storage unavailable.";}
    }

    function renderPlan(area,proposal) {
        const p=proposal.plan;
        const cash=p.pairs.map(x=>
            `<li>${esc(x.pc.date)} &nbsp; Cloud #${x.cloud.transNo} → PC #${x.pc.transNo}
            <br>PC: ${esc(x.pc.rows.map(r=>r.details).join(" / "))}
            <br>Cloud: ${esc(x.cloud.rows.map(r=>r.details).join(" / "))}</li>`
        ).join("");
        const rows=p.extra.map(s=>{
            const c=saleCalc(s);
            return [s.transNo,esc(s.date),esc(accountName(s.customer)),
                esc(s.vehicle),Number(c.ton.toFixed(3)),round(c.gross).toLocaleString("en-PK")];
        });
        area.innerHTML=`
            <div class="panel" style="margin:12px 0;overflow-wrap:anywhere">
                <h3>${proposal.finish?"Finish the saved merge":"Review before merging"}</h3>
                <p><b>${p.extra.length} sales · ${Number(p.ton.toFixed(3))} ton · Rs ${round(p.gross).toLocaleString("en-PK")}</b></p>
                <p>Sales ${p.from} → ${p.to} &nbsp; | &nbsp; Accounts ${p.accounts} &nbsp; | &nbsp; Cash Books ${p.books}</p>
                ${table(["No.","Date","Customer","Vehicle","Ton","Gross"],rows)}
                ${p.accountChanges.length?"<p>"+p.accountChanges.map(esc).join("<br>")+"</p>":""}
                ${cash?`<p>Confirm these are the same payments. Each book will be counted once.
                PC numbers and notes stay in Cash Book. Cloud notes stay in Entry History.</p>
                <ul style="padding-left:20px">${cash}</ul>`:""}
                <p>${proposal.finish?
                "The merged copy is already in the cloud. Finish updating this PC only.":
                "This will update this PC and the cloud. Both original copies will be saved on this PC. Check for unsynced mobile entries first."}</p>
                <div class="actions">
                    <button class="save" id="cloud-apply">${proposal.finish?"Finish Sync":"Confirm Merge"}</button>
                    <button id="cloud-cancel">Cancel</button>
                </div>
            </div>`;
        $("cloud-cancel").onclick=()=>{
            area.replaceChildren();
            status("Merge cancelled - No changes made");
        };
        const button=$("cloud-apply");
        button.onclick=()=>reviewSync({...proposal,area,button});
    }

    // Read and validate both copies first. No financial data is written on review.
    // The Firestore revision and the local snapshot must still match on confirmation.
    async function reviewSync(proposal=null) {
        if(busy){status("Cloud check in progress - Please try again");return;}
        const area=$("cloud-preview");
        if(!area || (proposal && (proposal.area!==area ||
            proposal.button!==$("cloud-apply"))))return;
        busy=true;
        clearTimeout(timer);
        area.replaceChildren();
        let submitted=false;
        try {
            requireOwner();
            const raw=localStorage.getItem(KEY);
            check(raw && currentCopy(raw),"Reload the PC with saved data before reviewing.");
            const ensure=()=>{
                requireOwner();
                check(currentCopy(raw) && area===$("cloud-preview"),
                    "PC data or page changed. Open Cloud Sync and review again.");
            };
            status("Verifying PC and cloud copies...");
            const h=await remoteHead();
            check(h,"No cloud backup found.");
            ensure();
            if(!proposal){
                const remote=await readCloud(h);
                ensure();
                if(remote===raw){
                    mark(h);
                    status("Cloud Connected - "+db.sales.length+" sales");
                    return;
                }
                const saved=JSON.parse(localStorage.getItem(RECOVERY)||"null");
                // A connection drop can occur after the transaction has committed.
                const finish=saved?.uid===OWNER && saved.pc===raw && saved.target===h.hash;
                const original=finish?saved.cloud:remote;
                const last=marker();
                if(!finish && last)check(last.rev!==h.rev && last.hash!==await hash(raw),
                    "Use Sync Now first. The copies do not need a manual merge.");
                const plan=mergePlan(raw,original);
                const digest=await hash(plan.merged);
                ensure();
                if(finish)check(plan.merged===remote,"Recovery snapshot differs. Keep both copies.");
                status("Review the totals and Cash Book matches below");
                renderPlan(area,{raw,h:{...h},original,plan,digest,finish});
                return;
            }
            check(raw===proposal.raw && sameRevision(h,proposal.h),
                "Data changed since review. Review both copies again.");
            const {plan,digest,original,finish}=proposal;
            const text=plan.merged;
            const data=JSON.parse(text);
            validateBackup(data);
            ensure();
            let next=h;
            if(!finish){
                const safety=JSON.stringify({uid:OWNER,pc:raw,cloud:original,target:digest});
                localStorage.setItem(RECOVERY,safety);
                check(localStorage.getItem(RECOVERY)===safety,
                    "Could not save safety copies. Free up space first.");
                showSavedCopies();
                const guard=()=>{
                    ensure();
                    check(localStorage.getItem(RECOVERY)===safety,
                        "Another review changed the backups. Please review again.");
                };
                guard();
                status("Saving verified merge...");
                submitted=true;
                next=await writeCloud(proposal.h.rev,text,digest,{head:proposal.h,guard});
                guard();
            }
            // Set the marker only after the exact merged data is on this device.
            ensure();
            localStorage.setItem(KEY,text);
            db=data;
            known=text;
            mark(next);
            refreshDashboard();
            area.innerHTML=`<div class="panel"><strong>Sync complete</strong>
                <p>PC and cloud saved with ${data.sales.length} sales and ${data.cash.length} Cash Books.
                Open Cloud Sync on your phone and tap Sync Now.</p></div>`;
            status("Cloud Connected - "+data.sales.length+" sales, "+data.cash.length+" Cash Books");
            again=true;
        } catch(e) {
            status((submitted?"Check sync again - ":"Review stopped - ")+e.message);
        } finally {
            busy=false;
            if(again){again=false;schedule();}
        }
    }

    async function synchronize(mode="auto"){
        if(!user || user.uid!==OWNER || !navigator.onLine)
            return;

        if(busy){
            if(mode==="upload")
                alert("Wait for cloud checking to finish, then click Upload Desktop Data again.");
            else again=true;
            return;
        }

        busy=true;

        try{
            if($("cloud-apply") && mode==="auto")return;
            status("Checking Cloud...");

            if(localStorage.getItem(KEY)!==known){
                status("Local Data Changed - Reload App");
                return;
            }

            const local=readLocal();
            const digest=await hash(local);
            const last=marker();
            const head=await remoteHead();
            if(user?.uid!==OWNER || auth?.currentUser?.uid!==OWNER)return;
            if(readLocal()!==local || localStorage.getItem(KEY)!==known){
                status("PC or phone data changed - Check again");
                again=localStorage.getItem(KEY)===known;
                return;
            }

            if(!head){
                if(mode==="upload" && !pristine(local)){
                    if(last)
                        throw Error(
                            "Previous cloud backup missing; review before upload"
                        );

                    await writeCloud(null,local,digest);
                    status("Cloud Connected");
                }else{
                    status("Cloud empty - Upload Desktop Data");
                }

                return;
            }

            if(mode==="upload"){
                status("Cloud already exists - Use Sync Now or Review Sync");
                return;
            }

            if(head.hash===digest){
                mark(head);
                status("Cloud Connected");
                return;
            }

            if(last && last.rev===head.rev){
                if(last.hash!==head.hash)
                    throw Error("Cloud revision mismatch");

                await writeCloud(head.rev,local,digest);
                status("Cloud Connected");
                return;
            }

            const safePull=(!last && pristine(local)) ||
                (last && last.hash===digest);

            if(!safePull){
                status("Sync Conflict - Use Review Sync on PC");
                return;
            }

            if(editing()){
                status("Cloud Update Waiting - Finish Entry");
                return;
            }

            const text=await readCloud(head);

            if(user?.uid!==OWNER || auth?.currentUser?.uid!==OWNER)return;
            if(readLocal()!==local || editing() || localStorage.getItem(KEY)!==known){
                status("Cloud Update Waiting");
                again=!editing() && localStorage.getItem(KEY)===known;
                return;
            }

            const data=JSON.parse(text);

            localStorage.setItem(KEY,text);
            known=text;
            db=data;

            mark(head);
            refreshDashboard();

            status("Cloud Connected - Updated ("+db.sales.length+" sales)");

        }catch(e){
            status("Sync Paused - "+e.message);
        }finally{
            busy=false;

            if(again){
                again=false;
                schedule();
            }
        }
    }

    function schedule(){
        if(!user)return;

        clearTimeout(timer);

        timer=setTimeout(
            ()=>synchronize(),600
        );
    }

    const saveLocal=saveData;

    saveData=function(){
        if(localStorage.getItem(KEY)!==known){
            alert("Another window changed the data. Reload before saving.");
            return false;
        }

        const ok=saveLocal();

        if(ok){
            known=localStorage.getItem(KEY);

            status(user
                ?"Saved Locally - Sync Pending"
                :"Local Mode"
            );

            schedule();
        }

        return ok;
    };

    const priorOpen=openPage;

    openPage=function(page){
        priorOpen(page);
        schedule();
    };

    window.addEventListener("storage",e=>{
        if(e.key===KEY && e.newValue && !editing()){
            try{
                const data=JSON.parse(e.newValue);

                validateBackup(data);

                db=data;
                known=e.newValue;

                refreshDashboard();
                schedule();

            }catch(error){
                status("Local data review needed");
            }
        }
    });

    window.addEventListener("online",()=>{
        initialize().then(schedule).catch(
            ()=>status("Local Mode - Cloud Unavailable")
        );
    });

    window.addEventListener("focus",()=>{if(navigator.onLine)schedule();});
    window.addEventListener("offline",()=>{
        status("Offline - Local Data Safe");
    });

    function cloudPage(){
        content("CLOUD SYNC",`
            <div class="panel" id="cloud-message">
                ${esc(message)}
            </div>

            ${user?`
                <p>Signed in:
                    ${esc(user.email||"MKB account")}
                </p>

                <div class="actions">
                    <button class="save" id="cloud-now">
                        Sync Now
                    </button>

                    <button id="cloud-review" type="button">Review Sync</button>
                    <button id="cloud-upload">
                        Upload Desktop Data
                    </button>

                    <button id="cloud-backup">
                        Download Cloud Backup
                    </button>

                    <button id="cloud-logout">
                        Logout
                    </button>
                </div>

                <div id="cloud-preview" aria-live="polite"></div>
                <p id="cloud-totals"></p>
                <p>For a conflict, use <b>Review Sync</b> on the PC with the extra sales.
                Check all matched payments before confirming. Upload Desktop Data is for an empty cloud only.</p>
                <div id="cloud-archive"></div>
            `:`
                <div class="form-grid">
                    <div>
                        <label>Email</label>
                        <input id="cloud-email"
                            type="email"
                            autocomplete="username">
                    </div>

                    <div>
                        <label>Password</label>
                        <input id="cloud-password"
                            type="password"
                            autocomplete="current-password">
                    </div>
                </div>

                <div class="actions">
                    <button class="save" id="cloud-login">
                        Login
                    </button>
                </div>

                <p>Use your existing MKB Firebase login.
                Local data is available without internet.
                Login protects cloud access, not files
                already saved on this device.</p>
            `}
        `);

        if(user){
            $("cloud-now").onclick=()=>{
                if(busy)return;
                $("cloud-preview").replaceChildren();
                return synchronize();
            };
            $("cloud-review").onclick=()=>reviewSync();
            showSavedCopies();
            showLocalTotals();

            $("cloud-upload").onclick=()=>{
                if($("cloud-apply")){status("Finish or cancel the current review first.");return;}
                if(confirm(
                    "Upload this desktop's current data to the private MKB cloud?"
                ))
                    synchronize("upload");
            };

            $("cloud-backup").onclick=async()=>{
                try{
                    const h=await remoteHead();

                    if(!h)throw Error("Cloud is empty");

                    downloadBackup(
                        JSON.parse(await readCloud(h)),
                        "MKB-Cloud-Backup"
                    );

                }catch(e){status(e.message);}
            };

            $("cloud-logout").onclick=async()=>{
                if(busy){
                    alert("Wait for sync to finish");
                    return;
                }

                await A.signOut(auth);
            };

        }else{

            $("cloud-login").onclick=async()=>{
                const email=$("cloud-email").value.trim();
                const password=$("cloud-password").value;

                if(!email || !password){
                    alert("Enter email and password");
                    return;
                }

                try{
                    await initialize();

                    await A.signInWithEmailAndPassword(
                        auth,email,password
                    );

                }catch(e){
                    status("Login failed - "+(e.code||e.message));
                }
            };
        }
    }

    async function initialize(){
        if(init)return init;

        init=(async()=>{
            const [app,authentication,firestore]=
                await Promise.all([
                    import(SDK+"firebase-app.js"),
                    import(SDK+"firebase-auth.js"),
                    import(SDK+"firebase-firestore.js")
                ]);

            A=authentication;
            F=firestore;

            const client=app.initializeApp(
                CONFIG,"mkb-new"
            );

            auth=A.getAuth(client);
            fs=F.getFirestore(client);

            A.onAuthStateChanged(auth,async account=>{
                if(unsubscribe){
                    unsubscribe();
                    unsubscribe=null;
                }

                user=null;

                if(account && account.uid===OWNER){
                    user=account;

                    status("Checking Cloud...");

                    unsubscribe=F.onSnapshot(
                        headRef(),
                        {includeMetadataChanges:true},

                        snap=>{
                            if(!snap.metadata.fromCache &&
                                !snap.metadata.hasPendingWrites)
                                schedule();
                        },

                        ()=>status("Cloud Unavailable - Local Mode")
                    );

                    schedule();

                }else{
                    status("Local Mode");

                    if(account)
                        await A.signOut(auth);
                }

                if($("cloud-message"))
                    cloudPage();
            });
        })();

        try{
            await init;
        }catch(e){
            init=null;
            status("Local Mode - Cloud Unavailable");
            throw e;
        }
    }

    pages["cloud-sync"]=cloudPage;

    const menu=Array.from(
        document.querySelectorAll(".menu")
    ).find(m=>
        m.firstElementChild?.textContent.trim()==="File"
    );

    if(menu?.querySelector(".dropdown"))
        menu.querySelector(".dropdown").insertAdjacentHTML(
            "beforeend",
            '<button data-page="cloud-sync">Cloud Sync / Login</button>'
        );

    const oldTools=pages.utilities;

    pages.utilities=function(){
        if(oldTools)oldTools();

        $("page-content").insertAdjacentHTML(
            "afterbegin",
            '<div class="actions"><button class="save" data-page="cloud-sync">Cloud Sync / Login</button></div>'
        );
    };

    if($("sync-status")){
        $("sync-status").style.cursor="pointer";
        $("sync-status").onclick=cloudPage;
    }

    initialize().catch(()=>{});

})();
/* MKB - SAFE ACCOUNT DELETE */

(() => {
    if(window.mkbSafeAccountDelete)return;
    window.mkbSafeAccountDelete=true;

    function deleteReason(a){
        if(!a)return "Account not found.";

        if(initialData().accounts.some(x=>x.id===a.id) ||
            a.legacyId!=null ||
            String(a.id).startsWith("sql-account-") ||
            ["OFFICE KHARCHA","SITE KHARCHA"].includes(
                a.name.trim().toUpperCase()
            ))
            return "This is a protected system or historical account.";

        if(Number(a.opening)!==0)
            return "Account has an opening balance.";

        if(db.sales.some(s=>s.customer===a.id) ||
            db.cash.some(b=>b.fund===a.id ||
                (b.rows||[]).some(r=>r.account===a.id)))
            return "Account has existing entries.";

        return "";
    }

    function deleteAccount(id){
        const a=getAccount(id);
        const reason=deleteReason(a);

        if(reason){
            alert(reason);
            return;
        }

        if(!confirm(
            "Permanently delete account: "+a.name+"?"
        ))return;

        const saved=changeData(
            "Account Deleted: "+a.name,
            ()=>{
                const reason=deleteReason(getAccount(id));

                if(reason)throw Error(reason);

                const accounts=db.accounts.filter(
                    x=>x.id!==id
                );

                validateBackup({...db,accounts});

                db.accounts=accounts;
            }
        );

        if(saved){
            alert("Account deleted successfully.");
            openPage("accounts");
        }
    }

    function deleteButton(id){
        return '<button type="button" class="btn delete" '+
            'style="margin-left:6px" data-delete-account="'+
            esc(id)+'">Delete</button>';
    }

    const originalList=accountsPage;

    accountsPage=function(){
        originalList();

        function addButtons(){
            document.querySelectorAll(
                "#account-table [data-edit-account]"
            ).forEach(edit=>{
                const id=edit.dataset.editAccount;

                if(!edit.parentElement.querySelector(
                    "[data-delete-account]"
                ))
                    edit.insertAdjacentHTML(
                        "afterend",deleteButton(id)
                    );
            });
        }

        const search=$("account-search");
        const filter=$("account-filter");

        const oldSearch=search.oninput;
        const oldFilter=filter.onchange;

        search.oninput=function(e){
            oldSearch.call(this,e);
            addButtons();
        };

        filter.onchange=function(e){
            oldFilter.call(this,e);
            addButtons();
        };

        addButtons();
    };

    pages.accounts=accountsPage;

    const originalForm=accountForm;

    accountForm=function(id=""){
        originalForm(id);

        if(id && $("account-form")){
            const actions=$("account-form")
                .querySelector(".actions");

            if(actions)
                actions.insertAdjacentHTML(
                    "beforeend",deleteButton(id)
                );
        }
    };

    document.addEventListener("click",e=>{
        const button=e.target.closest(
            "[data-delete-account]"
        );

        if(!button)return;

        e.preventDefault();

        deleteAccount(button.dataset.deleteAccount);
    });

})();
/* MKB - AUTOMATIC LOCAL BACKUP */

(() => {
    if(window.mkbAutoBackup)return;
    window.mkbAutoBackup=true;

    const supported=
        typeof window.showDirectoryPicker==="function" &&
        typeof indexedDB!=="undefined";

    const permission={mode:"readwrite"};
    const settingKey=KEY+"_AUTO_BACKUP_SETTING";

    let folder=null;
    let busy=false;
    let timer;
    let lastRaw=null;
    let lastDay="";
    let message="Auto Backup not configured";
    let connection;

    function say(text){
        message=text;

        if($("auto-backup-message"))
            $("auto-backup-message").textContent=text;

        if($("auto-backup-folder"))
            $("auto-backup-folder").textContent=
                folder?.name||"Not selected";

        if(folder && $("app-status") &&
            /^Backup saved|^Backup paused|^Backup failed/.test(text))
            $("app-status").textContent=text;
    }

    function connect(){
        if(!connection){
            connection=new Promise((resolve,reject)=>{

                const req=indexedDB.open(
                    "MKB-New-Local-Backup",1
                );

                req.onupgradeneeded=()=>{
                    req.result.createObjectStore("settings");
                };

                req.onsuccess=()=>resolve(req.result);
                req.onerror=()=>reject(req.error);

            }).catch(e=>{
                connection=null;
                throw e;
            });
        }

        return connection;
    }

    async function setting(action,value){
        const idb=await connect();

        return new Promise((resolve,reject)=>{

            const tx=idb.transaction(
                "settings",
                action==="get"?"readonly":"readwrite"
            );

            const store=tx.objectStore("settings");

            const req=action==="get"
                ?store.get("folder")
                :action==="set"
                    ?store.put(value,"folder")
                    :store.delete("folder");

            tx.oncomplete=()=>resolve(req.result);
            tx.onerror=()=>reject(tx.error);
            tx.onabort=()=>reject(
                tx.error||Error("Settings not saved")
            );
        });
    }

    async function backup(force=false){

        if(!folder || busy)return;

        busy=true;
        const target=folder;

        try{

            const run=async()=>{

                if(folder!==target)return;

                const raw=localStorage.getItem(KEY);

                if(!raw){
                    say("No saved accounting data yet");
                    return;
                }

                const day=today();

                if(!force && raw===lastRaw && day===lastDay)
                    return;

                if(await target.queryPermission(permission)
                    !=="granted"){
                    say("Backup paused - Reconnect folder");
                    return;
                }

                const data=JSON.parse(raw);

                validateBackup(data);

                const name="MKB-New-Auto-"+day+".json";

                const file=await target.getFileHandle(
                    name,{create:true}
                );

                let stream;

                try{

                    stream=await file.createWritable();

                    await stream.write(
                        JSON.stringify(data,null,2)
                    );

                    if(folder!==target){
                        await stream.abort();
                        return;
                    }

                    await stream.close();

                }catch(e){

                    if(stream)
                        try{
                            await stream.abort();
                        }catch(_){}

                    throw e;
                }

                lastRaw=raw;
                lastDay=day;

                say("Backup saved: "+name);
            };

            if(navigator.locks?.request)
                await navigator.locks.request(
                    KEY+"-auto-backup",run
                );
            else await run();

        }catch(e){

            say("Backup failed - "+e.message);

        }finally{

            busy=false;
        }
    }

    function scheduleBackup(){

        if(!folder)return;

        clearTimeout(timer);

        timer=setTimeout(()=>backup(),300);
    }

    function signal(){

        try{
            localStorage.setItem(
                settingKey,crypto.randomUUID()
            );
        }catch(e){}
    }

    async function restoreFolder(){

        if(!supported)return;

        try{

            folder=await setting("get")||null;

            lastRaw=null;
            lastDay="";

            if(folder){

                say("Backup folder: "+folder.name);

                await backup();

            }else{

                say("Auto Backup not configured");
            }

        }catch(e){

            say("Backup settings unavailable - "+e.message);
        }
    }

    function autoBackupPage(){

        content("AUTO BACKUP",`

            <div class="panel">

                <p>
                    <b>Backup Folder:</b>

                    <span id="auto-backup-folder">
                        ${esc(folder?.name||"Not selected")}
                    </span>
                </p>

                <p id="auto-backup-message">
                    ${esc(message)}
                </p>

            </div>

            ${supported?`

                <div class="actions">

                    <button class="save" id="auto-select">
                        Select Backup Folder
                    </button>

                    <button id="auto-reconnect">
                        Reconnect Folder
                    </button>

                    <button id="auto-now">
                        Backup Now
                    </button>

                    <button id="auto-stop">
                        Turn Off
                    </button>

                </div>

                <p>
                    One dated JSON backup per day,
                    updated after saved entries and
                    cloud updates while the app is open.
                </p>

            `:`

                <p>
                    Auto Backup requires a supported desktop browser.
                    Use Complete Backup on this device.
                </p>

            `}

        `);

        if(!supported)return;

        $("auto-select").onclick=async()=>{

            if(busy){
                alert("Wait for backup to finish.");
                return;
            }

            busy=true;

            try{

                const selected=await window.showDirectoryPicker({
                    mode:"readwrite",
                    id:"mkb-local-backups"
                });

                await setting("set",selected);

                folder=selected;
                lastRaw=null;
                lastDay="";

                signal();

                say("Backup folder: "+folder.name);

            }catch(e){

                if(e.name!=="AbortError")
                    say("Backup setup failed - "+e.message);

            }finally{

                busy=false;
            }

            await backup(true);
        };

        $("auto-reconnect").onclick=async()=>{

            if(!folder){
                alert("Select a backup folder first.");
                return;
            }

            if(busy){
                alert("Wait for backup to finish.");
                return;
            }

            try{

                const result=await folder.requestPermission(
                    permission
                );

                if(result==="granted")
                    await backup(true);
                else
                    say("Backup paused - Folder permission required");

            }catch(e){

                say("Backup paused - "+e.message);
            }
        };

        $("auto-now").onclick=()=>{

            if(!folder){
                alert("Select a backup folder first.");
                return;
            }

            backup(true);
        };

        $("auto-stop").onclick=async()=>{

            if(busy){
                alert("Wait for backup to finish.");
                return;
            }

            if(!folder)return;

            if(!confirm(
                "Stop automatic local backups? Existing files will be kept."
            ))return;

            busy=true;

            try{

                await setting("delete");

                folder=null;

                clearTimeout(timer);

                signal();

                say("Auto Backup turned off");

            }catch(e){

                say("Backup settings failed - "+e.message);

            }finally{

                busy=false;
            }
        };
    }

    pages["auto-backup"]=autoBackupPage;

    const fileMenu=Array.from(
        document.querySelectorAll(".menu")
    ).find(m=>
        m.firstElementChild?.textContent.trim()==="File"
    );

    if(fileMenu?.querySelector(".dropdown"))

        fileMenu.querySelector(".dropdown").insertAdjacentHTML(
            "beforeend",
            '<button data-page="auto-backup">Auto Backup</button>'
        );

    const oldUtilities=pages.utilities;

    pages.utilities=function(){

        if(oldUtilities)oldUtilities();

        $("page-content").insertAdjacentHTML(
            "afterbegin",
            '<div class="actions"><button data-page="auto-backup">Auto Backup</button></div>'
        );
    };

    if(!supported)return;

    const oldRefresh=refreshDashboard;

    refreshDashboard=function(){

        oldRefresh.apply(this,arguments);

        scheduleBackup();
    };

    window.addEventListener("storage",e=>{

        if(e.key===KEY)
            scheduleBackup();

        if(e.key===settingKey)
            restoreFolder();
    });

    window.addEventListener("focus",()=>backup());

    setInterval(()=>backup(),5000);

    restoreFolder();

})();
/* MKB - REPORT COLORS & MONTHLY EXPENSE REPORTS */

(() => {
    if(window.mkbMonthlyExpenses)return;
    window.mkbMonthlyExpenses=true;

    function amountColor(label){

        const t=String(label||"").trim();

        if(/^(?:(?:total|opening)\s+)?banam\b/i.test(t))
            return "#dc2626";

        if(/^(?:(?:total|opening)\s+)?jama\b/i.test(t))
            return "#15803d";

        return "";
    }

    function paintAmount(el,color){

        if(!el || !color)return;

        el.style.setProperty(
            "color",color,"important"
        );

        el.querySelectorAll(
            "input,span,div,strong,b,h2,h3,h4"
        ).forEach(x=>
            x.style.setProperty(
                "color",color,"important"
            )
        );
    }

    function paintReports(root){

        if(!root)return;

        root.querySelectorAll("table").forEach(t=>{

            const head=t.tHead?.rows[0] ||
                Array.from(t.rows).find(r=>
                    Array.from(r.cells).some(
                        c=>c.tagName==="TH"
                    )
                );

            const columns=[];

            if(head){

                let i=0;

                Array.from(head.cells).forEach(c=>{

                    columns[i]=amountColor(
                        c.textContent
                    );

                    i+=c.colSpan||1;
                });
            }

            Array.from(t.rows).forEach(row=>{

                if(row===head)return;

                let i=0;

                Array.from(row.cells).forEach(cell=>{

                    const span=cell.colSpan||1;

                    if(cell.tagName==="TD" && span===1)
                        paintAmount(cell,columns[i]);

                    i+=span;
                });

                if(row.cells.length===2 &&
                    row.cells[0].tagName==="TD")

                    paintAmount(
                        row.cells[1],
                        amountColor(row.cells[0].textContent)
                    );
            });
        });

        root.querySelectorAll("label,strong").forEach(label=>{

            const color=amountColor(label.textContent);
            const value=label.nextElementSibling;

            if(color && value &&
                value.matches("input,h2,h3,h4,span"))

                paintAmount(value,color);
        });

        root.querySelectorAll(".cash-out,#a-debit")
            .forEach(x=>paintAmount(x,"#dc2626"));

        root.querySelectorAll(".cash-in,#a-credit")
            .forEach(x=>paintAmount(x,"#15803d"));
    }

    const oldReport=showReport;

    showReport=function(html){

        oldReport(html);

        paintReports($("report-result"));
        paintReports($("print-area"));
    };

    const observer=new MutationObserver(()=>{

        paintReports($("page-content"));
    });

    if($("page-content"))

        observer.observe($("page-content"),{
            childList:true,
            subtree:true
        });

    paintReports($("page-content"));


    /* MONTHLY OFFICE & SITE EXPENSES */

    const types={

        office:{
            id:"sql-account-7",
            name:"OFFICE KHARCHA"
        },

        site:{
            id:"sql-account-8",
            name:"SITE KHARCHA"
        }
    };

    function expenseAccount(kind){

        const t=types[kind];

        return db.accounts.find(a=>
            a.id===t.id && a.type==="Expense"
        ) || db.accounts.find(a=>
            a.type==="Expense" &&
            a.name.trim().toUpperCase()===t.name
        );
    }

    function expenseKind(a){

        return a && Object.keys(types).find(k=>
            expenseAccount(k)?.id===a.id
        );
    }

    function monthData(account,month){

        if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))
            throw Error("Select a valid month");

        const [year,m]=month.split("-").map(Number);

        const last=new Date(
            Date.UTC(year,m,0)
        ).getUTCDate();

        const from=month+"-01";

        const to=month+"-"+
            String(last).padStart(2,"0");

        let debit=0;
        let credit=0;
        let running=0;

        const rows=[];

        for(const p of postings()){

            if(p.account!==account.id ||
                p.date<from ||
                p.date>to ||
                (!p.debit && !p.credit))

                continue;

            debit=round(debit+p.debit);

            credit=round(credit+p.credit);

            running=round(
                running+p.debit-p.credit
            );

            rows.push({
                date:p.date,
                details:p.details,
                debit:p.debit,
                credit:p.credit,
                balance:running
            });
        }

        return {
            from,to,rows,debit,credit,
            balance:running
        };
    }

    const dateText=d=>
        d.split("-").reverse().join("/");


    function expenseReport(
        kind,
        selectedMonth=today().slice(0,7)
    ){

        const title=types[kind].name+
            " MONTHLY REPORT";

        content(title,`

            <div class="form-grid">

                <div>

                    <label>Select Month</label>

                    <input type="month"
                        id="expense-month"
                        value="${esc(selectedMonth)}">

                </div>

            </div>

            <div class="actions">

                <button class="save" id="expense-view">
                    View
                </button>

                <button id="expense-print">
                    PDF / Print
                </button>

                <button id="expense-export">
                    Excel Export
                </button>

                <button data-page="reports">
                    Reports
                </button>

            </div>

            <div id="report-result"></div>

        `);

        const headers=[
            "Date",
            "Details",
            "Banam",
            "Jama",
            "Balance"
        ];

        let exportRows=[];

        function generate(){

            try{

                const account=expenseAccount(kind);

                if(!account)
                    throw Error("Expense account not found");

                const month=$("expense-month").value;

                const d=monthData(account,month);

                exportRows=[

                    [
                        dateText(d.from),
                        "Month Opening",
                        0,0,0
                    ],

                    ...d.rows.map(r=>[
                        dateText(r.date),
                        r.details,
                        r.debit,
                        r.credit,
                        r.balance
                    ]),

                    [
                        "TOTAL","",
                        d.debit,
                        d.credit,
                        d.balance
                    ]
                ];

                const rows=[

                    [
                        dateText(d.from),
                        "Month Opening",
                        "0","0",
                        balance(0)
                    ],

                    ...d.rows.map(r=>[

                        esc(dateText(r.date)),

                        esc(r.details),

                        money(r.debit),

                        money(r.credit),

                        balance(r.balance)
                    ])
                ];

                showReport(`

                    <div style="max-width:900px;margin:10px auto">

                        ${reportHeader(
                            title,
                            dateText(d.from)+" TO "+dateText(d.to)
                        )}

                        ${table(headers,rows,`

                            <tr>

                                <td colspan="2">
                                    TOTAL
                                </td>

                                <td>${money(d.debit)}</td>

                                <td>${money(d.credit)}</td>

                                <td>${balance(d.balance)}</td>

                            </tr>

                        `)}

                        <p style="text-align:right;font-weight:bold">

                            Monthly Net Expense:

                            ${balance(d.balance)}

                        </p>

                    </div>

                `);

                return true;

            }catch(e){

                showReport(
                    '<p class="negative">'+
                    esc(e.message)+'</p>'
                );

                return false;
            }
        }

        $("expense-month").onchange=generate;

        $("expense-view").onclick=generate;

        $("expense-print").onclick=()=>{

            if(generate())
                printCurrentReport();
        };

        $("expense-export").onclick=()=>{

            if(generate())

                downloadCSV(
                    kind+"-kharcha-"+
                    $("expense-month").value+".csv",
                    headers,
                    exportRows
                );
        };

        generate();
    }


    pages["office-monthly"]=()=>
        expenseReport("office");

    pages["site-monthly"]=()=>
        expenseReport("site");


    /* ACCOUNT LEDGER MONTHLY VIEW */

    const oldLedger=ledgerPage;

    ledgerPage=function(id=""){

        const kind=expenseKind(getAccount(id));

        if(kind){

            expenseReport(kind);

            return;
        }

        oldLedger(id);

        const button=$("generate-ledger");

        if(!button)return;

        const generate=button.onclick;

        button.onclick=function(e){

            const name=$("ledger-account")
                .value.trim().toLowerCase();

            const a=db.accounts.find(x=>
                x.name.trim().toLowerCase()===name
            );

            const kind=expenseKind(a);

            if(kind){

                const month=(

                    $("ledger-from").value ||

                    $("ledger-to").value ||

                    today()

                ).slice(0,7);

                expenseReport(kind,month);

                return;
            }

            return generate.call(this,e);
        };
    };

    pages.ledger=()=>ledgerPage();


    /* DESKTOP & MOBILE REPORT MENU */

    const buttons=

        '<button data-page="office-monthly">Office Kharcha</button>'+

        '<button data-page="site-monthly">Site Kharcha</button>';

    const menu=Array.from(
        document.querySelectorAll(".menu")
    ).find(m=>
        m.firstElementChild?.textContent.trim()==="Reports"
    );

    if(menu?.querySelector(".dropdown"))

        menu.querySelector(".dropdown").insertAdjacentHTML(
            "beforeend",buttons
        );

    const oldReports=pages.reports;

    pages.reports=function(){

        oldReports();

        $("page-content").insertAdjacentHTML(

            "beforeend",

            '<div class="form-grid" style="margin-top:12px">'+

            buttons+'</div>'
        );
    };

})();
/* MKB - CUSTOMER LEDGER WITH TON */

(() => {
    if(window.mkbCustomerLedgerTon)return;
    window.mkbCustomerLedgerTon=true;

    const tonText=v=>Number(v).toLocaleString(
        "en-PK",{maximumFractionDigits:3}
    );

    const fullDate=d=>
        d?d.split("-").reverse().join("/"):"";

    function customerLedgerData(account,from,to){

        const entries=postings().filter(
            p=>p.account===account.id
        );

        const sales=new Map(

            db.sales.filter(
                s=>s.customer===account.id
            ).map(s=>[s.id,s])
        );

        let opening=num(account.opening);

        for(const p of entries){

            if(from && p.date<from)

                opening+=p.debit-p.credit;
        }

        opening=round(opening);

        let running=opening;
        let totalTon=0;
        let totalDebit=0;
        let totalCredit=0;

        const rows=[];

        for(const p of entries){

            if(from && p.date<from)continue;

            if(to && p.date>to)continue;

            const s=sales.get(p.source);

            const ton=s && s.date===p.date
                ?num(saleCalc(s).ton):0;

            totalTon+=ton;

            totalDebit+=p.debit;

            totalCredit+=p.credit;

            running=round(
                running+p.debit-p.credit
            );

            rows.push({

                date:p.date,

                ton,

                details:p.details,

                debit:p.debit,

                credit:p.credit,

                balance:running
            });
        }

        return {

            opening,

            rows,

            totalTon,

            totalDebit:round(totalDebit),

            totalCredit:round(totalCredit),

            closing:running
        };
    }


    function generateCustomerLedger(account){

        const from=$("ledger-from").value;

        const to=$("ledger-to").value;

        if(from && to && from>to){

            alert("Check date range");

            return false;
        }

        const r=customerLedgerData(
            account,from,to
        );

        const rows=[

            [
                "",
                "0",
                "Previous Balance",

                '<span class="negative">0</span>',

                '<span class="positive">0</span>',

                balance(r.opening)
            ],

            ...r.rows.map(p=>[

                esc(fullDate(p.date)),

                '<div class="amount">'+
                    tonText(p.ton)+'</div>',

                esc(p.details),

                '<div class="amount negative">'+
                    money(p.debit)+'</div>',

                '<div class="amount positive">'+
                    money(p.credit)+'</div>',

                '<div class="amount">'+
                    balance(p.balance)+'</div>'
            ])
        ];


        showReport(`

            ${reportHeader(

                "ACCOUNT LEDGER",

                (from?fullDate(from):"Beginning")+

                " TO "+

                (to?fullDate(to):"All Dates")
            )}

            <div class="panel">

                <strong>Account:</strong>
                ${esc(account.name)}

                <br>

                <strong>City:</strong>
                ${esc(account.city||"-")}

                <br>

                <strong>Phone:</strong>
                ${esc(account.phone||"-")}

            </div>

            ${table(

                [
                    "Date",
                    "Ton",
                    "Details",
                    "Banam",
                    "Jama",
                    "Balance"
                ],

                rows,

                `<tr>

                    <td>
                        <b>TOTAL</b>
                    </td>

                    <td class="amount">
                        <b>${tonText(r.totalTon)}</b>
                    </td>

                    <td></td>

                    <td class="amount negative">
                        ${money(r.totalDebit)}
                    </td>

                    <td class="amount positive">
                        ${money(r.totalCredit)}
                    </td>

                    <td class="amount">
                        ${balance(r.closing)}
                    </td>

                </tr>`
            )}

            <div style="text-align:right;margin-top:12px">

                <strong>Total Ton:</strong>

                ${tonText(r.totalTon)}

                &nbsp; | &nbsp;

                <strong>Closing Balance:</strong>

                ${balance(r.closing)}

            </div>
        `);

        return true;
    }


    function selectedCustomer(){

        const name=$("ledger-account")
            ?.value.trim().toLowerCase();

        return db.accounts.find(a=>

            a.type==="Customer" &&

            a.name.trim().toLowerCase()===name
        );
    }


    const previousLedger=ledgerPage;

    ledgerPage=function(id=""){

        previousLedger(id);

        const view=$("generate-ledger");

        const print=$("print-ledger");

        if(!view || !print)return;

        const oldView=view.onclick;

        const oldPrint=print.onclick;

        view.onclick=function(e){

            const customer=selectedCustomer();

            if(customer)

                return generateCustomerLedger(customer);

            return oldView.call(this,e);
        };


        print.onclick=function(e){

            const customer=selectedCustomer();

            if(customer){

                if(generateCustomerLedger(customer))

                    printCurrentReport(false);

                return;
            }

            return oldPrint.call(this,e);
        };


        if(id && selectedCustomer())

            generateCustomerLedger(selectedCustomer());
    };

    pages.ledger=()=>ledgerPage();

})();
/* MKB - EDIT OLD CASH BOOK */

;(() => {

    if(window.mkbCashEdit1)return;
    window.mkbCashEdit1=true;

    const original=cashForm;

    const find=id=>db.cash.find(b=>b.id===id);

    const dateText=d=>
        d.split("-").reverse().join("/");

    const fmt=n=>n.toLocaleString(
        "en-PK",{maximumFractionDigits:2}
    );

    function byDate(day){

        openPage("cash-records");

        $("cash-from").value=day;
        $("cash-to").value=day;
        $("cash-filter").value="";

        $("cash-to").onchange();
    }


    cashForm=function(id=""){

        const book=find(id);

        if(id && !book)
            return alert("Reopen Cash Book Records.");

        original(id);

        if(book?.legacyDirect){

            const panel=$("page-content");

            panel.querySelector(".actions")
                .insertAdjacentHTML("afterbegin",

                `<button type="button"
                    class="save" id="hc-edit">
                    Edit Entries
                </button>`
            );

            $("hc-edit").onclick=()=>edit(book);

            panel.querySelectorAll("p").forEach(p=>{

                if(/read-only/i.test(p.textContent))
                    p.remove();
            });

            if(book.mkbEdits?.length){

                for(const area of [
                    $("report-result"),
                    $("print-area")
                ]){

                    const summary=
                        area.querySelectorAll("table")[1];

                    summary?.querySelectorAll(
                        "th,td:first-child"
                    ).forEach(c=>{

                        if(c.textContent.trim()
                            .startsWith("Original "))

                            c.textContent=c.textContent.replace(
                                "Original ","Corrected "
                            );
                    });

                    area.querySelectorAll("p").forEach(p=>{

                        if(/^Original (record|journal)/
                            .test(p.textContent.trim()))

                            p.textContent=
                                "Corrected journal. Original kept in the import archive.";
                    });
                }
            }

        }else if(!id && $("cb-records")){

            $("cb-records").insertAdjacentHTML(
                "beforebegin",

                `<button type="button" id="hc-date">
                    Edit by Date
                </button>`
            );

            $("hc-date").onclick=()=>{

                const day=$("cb-date").value;

                if(!day)
                    return alert("Select a date.");

                if(!db.cash.some(b=>b.date===day))

                    return alert(
                        "No saved cash book on this date."
                    );

                if([
                    $("cb-remarks"),
                    ...$("cash-rows").querySelectorAll("input")
                ].some(x=>x.value.trim()) &&
                    !confirm("Discard unsaved entries?"))
                    return;

                byDate(day);
            };
        }
    };


    function edit(book){

        if(find(book.id)!==book)
            return alert("Record changed. Reopen it.");

        const snapshot=JSON.stringify(book);

        const names=new Map(

            db.accounts.map(a=>[
                a.name.trim().toLowerCase(),a
            ])
        );

        const options=[...db.accounts]

            .sort((a,b)=>a.name.localeCompare(b.name))

            .map(a=>
                '<option value="'+esc(a.name)+'"></option>'
            ).join("");

        const fields=book.rows.map((r,i)=>[

            i+1,

            `<input list="hc-list"
                autocomplete="off"
                id="ha${i}"
                value="${esc(accountName(r.account))}"
                required>`,

            `<textarea rows="1"
                id="hd${i}">${esc(r.details)}</textarea>`,

            ...["out","in"].map(k=>

                `<input id="h${k}${i}"
                    type="number"
                    class="cash-${k}"
                    min="0"
                    step="0.01"
                    inputmode="decimal"
                    value="${r[k]||""}"
                    placeholder="0">`
            )
        ]);


        content("EDIT CASH BOOK - "+dateText(book.date),`

            <style>

                #hc-form .table-wrap{
                    overflow:auto;
                    max-height:55vh;
                }

                #hc-form table{
                    min-width:680px;
                    width:100%;
                }

                #hc-form td{
                    padding:4px;
                }

                #hc-form input,
                #hc-form textarea{
                    box-sizing:border-box;
                    width:100%;
                    font-size:15px;
                    padding:7px;
                }

                #hc-form input[type=number]{
                    text-align:right;
                    min-width:108px;
                }

                #hc-form .cash-out{
                    color:#dc2626!important;
                }

                #hc-form .cash-in{
                    color:#15803d!important;
                }

                #hc-form th{
                    position:sticky;
                    top:0;
                    z-index:1;
                }

                @media(max-width:720px){

                    #hc-form table,
                    #hc-form tbody{
                        display:block;
                        min-width:0!important;
                    }

                    #hc-form thead{
                        display:none;
                    }

                    #hc-form tr{
                        display:grid;
                        grid-template-columns:1fr 1fr;
                        padding:6px;
                        border-bottom:1px solid #94a3b8;
                    }

                    #hc-form td{
                        display:block;
                        min-width:0;
                        border:none;
                        text-align:left;
                    }

                    #hc-form td:nth-child(-n+3){
                        grid-column:1/-1;
                    }

                    #hc-form td:first-child:before{
                        content:"Entry ";
                    }

                    #hc-form td:nth-child(4):before{
                        content:"Banam";
                        color:#dc2626;
                    }

                    #hc-form td:nth-child(5):before{
                        content:"Jama";
                        color:#15803d;
                    }

                    #hc-form input,
                    #hc-form textarea{
                        font-size:16px;
                        min-width:0!important;
                    }
                }

            </style>


            <form id="hc-form">

                <datalist id="hc-list">
                    ${options}
                </datalist>

                ${table(
                    [
                        "#",
                        "Account Name",
                        "Details",
                        "Banam",
                        "Jama"
                    ],
                    fields
                )}

                <p id="hc-sum"></p>

                <div class="actions">

                    <button class="save" type="submit">
                        Update Cash Book
                    </button>

                    <button type="button" id="hc-cancel">
                        Cancel
                    </button>

                </div>

            </form>
        `);


        const form=$("hc-form");

        const amount=id=>Number($(id).value);


        function totals(){

            let banam=0;
            let jama=0;

            book.rows.forEach((r,i)=>{

                banam+=Math.round(
                    amount("hout"+i)*100
                );

                jama+=Math.round(
                    amount("hin"+i)*100
                );
            });

            const previous=book.legacyHeader.previous;

            const balance=round(
                previous+(jama-banam)/100
            );

            $("hc-sum").innerHTML=

                '<b class="negative">Banam '+
                fmt(banam/100)+

                '</b> | <b class="positive">Jama '+
                fmt(jama/100)+

                '</b> | Day balance '+
                fmt(balance);

            return {

                ...book.legacyHeader,

                banam:banam/100,

                jama:jama/100,

                balance
            };
        }


        form.oninput=e=>{

            const m=/^h(out|in)([0-9]+)$/
                .exec(e.target.id);

            if(m && Number(e.target.value)>0)

                $(m[1]==="out"
                    ?"hin"+m[2]
                    :"hout"+m[2]
                ).value="";

            totals();
        };


        totals();


        $("hc-cancel").onclick=()=>
            cashForm(book.id);


        form.onsubmit=e=>{

            e.preventDefault();

            const changes=[];
            const rows=[];

            for(const [i,r] of book.rows.entries()){

                const a=names.get(
                    $("ha"+i).value.trim().toLowerCase()
                );

                const out=amount("hout"+i);

                const incoming=amount("hin"+i);

                if(!a)
                    return alert(
                        "Select a valid account in row "+(i+1)
                    );

                if(window.mkbMigration20 && a.id==="cash")
                    return alert(
                        "Cash in Hand cannot be used in this imported journal."
                    );

                if(![out,incoming].every(
                    n=>Number.isFinite(n)&&n>=0
                ) || (out>0)===(incoming>0))

                    return alert(
                        "Enter either Banam or Jama in row "+(i+1)
                    );

                const details=$("hd"+i).value;

                const next={

                    ...r,

                    account:a.id,

                    details,

                    out,

                    in:incoming
                };

                rows.push(next);

                if(
                    a.id!==r.account ||
                    details!==r.details ||
                    out!==r.out ||
                    incoming!==r.in
                )

                    changes.push({

                        row:i+1,

                        before:r,

                        after:next
                    });
            }


            if(!changes.length)
                return alert("No changes.");


            const h=totals();

            const warning=
                h.balance!==book.legacyHeader.balance

                ?"\nDay balance changed from "+
                    fmt(book.legacyHeader.balance)+
                    " to "+fmt(h.balance)+
                    ". Check both sides before saving."

                :"";


            if(!confirm(

                "Update "+dateText(book.date)+

                " - rows "+

                changes.map(c=>c.row).join(", ")+

                "?\n"+$("hc-sum").textContent+

                warning

            ))return;


            const ok=changeData(

                "Cash Book corrected "+book.date+

                " - rows "+

                changes.map(c=>c.row).join(", "),

                ()=>{

                    if(JSON.stringify(find(book.id))!==snapshot)

                        throw Error(
                            "Record changed. Reopen it."
                        );

                    const next={

                        ...book,

                        rows,

                        legacyHeader:h,

                        mkbEdits:[

                            ...(book.mkbEdits||[]),

                            {
                                at:new Date().toISOString(),
                                changes
                            }
                        ]
                    };

                    const cash=db.cash.map(
                        b=>b.id===book.id?next:b
                    );

                    validateBackup({...db,cash});

                    db.cash=cash;
                }
            );


            if(ok){

                cashForm(book.id);

                alert("Cash Book updated on this device.");
            }
        };
    }

})();
/* MKB CASH BOOK EDIT & DELETE ROW V2 */

;(() => {

  if(window.mkbCashEdit2)return;
  window.mkbCashEdit2=true;

  const open=cashForm;

  const find=id=>db.cash.find(b=>b.id===id);

  const fmt=n=>n.toLocaleString(
    "en-PK",{maximumFractionDigits:2}
  );

  const date=d=>d.split("-").reverse().join("/");


  cashForm=function(id=""){

    const b=find(id);

    if(id && !b)
      return alert("Reopen Cash Book Records.");

    open(id);

    if(!id && !$("hc-date") && $("cb-records")){

      $("cb-records").insertAdjacentHTML(
        "beforebegin",

        `<button type="button" id="hc-date">
            Edit by Date
        </button>`
      );

      $("hc-date").onclick=()=>{

        const d=$("cb-date").value;

        if(!d || !db.cash.some(x=>x.date===d))
          return alert("No records on this date.");

        if([
          $("cb-remarks"),
          ...$("cash-rows").querySelectorAll("input")
        ].some(x=>x.value.trim()) &&
          !confirm("Discard unsaved entries?"))
          return;

        openPage("cash-records");

        $("cash-from").value=d;
        $("cash-to").value=d;
        $("cash-filter").value="";

        $("cash-to").onchange();
      };
    }

    if(!b?.legacyDirect)return;

    if(!$("hc-edit")){

      $("page-content").querySelector(".actions")
        .insertAdjacentHTML("afterbegin",

          `<button type="button"
            class="save" id="hc-edit">
            Edit Entries
          </button>`
        );

      $("page-content").querySelectorAll("p")
        .forEach(p=>{
          if(/read-only/i.test(p.textContent))
            p.remove();
        });
    }

    if(b.mkbEdits?.length){

      for(const area of [
        $("report-result"),
        $("print-area")
      ]){

        const summary=area.querySelectorAll("table")[1];

        summary?.querySelectorAll(
          "th,td:first-child"
        ).forEach(c=>{

          c.textContent=c.textContent.replace(
            /^\s*Original /,"Corrected "
          );
        });

        area.querySelectorAll("p").forEach(p=>{

          if(/^Original (record|journal)/
            .test(p.textContent.trim()))

            p.textContent=
              "Corrected journal. Original kept in archive.";
        });
      }
    }

    $("hc-edit").onclick=()=>edit(b);
  };


  function edit(b){

    if(find(b.id)!==b)
      return alert("Record changed. Reopen it.");

    const snapshot=JSON.stringify(b);

    const removed=new Set();

    const names=new Map(
      db.accounts.map(a=>[
        a.name.trim().toLowerCase(),a
      ])
    );

    const options=[...db.accounts]

      .sort((a,c)=>a.name.localeCompare(c.name))

      .map(a=>
        '<option value="'+esc(a.name)+'"></option>'
      ).join("");


    const fields=b.rows.map((r,i)=>[

      i+1,

      `<input id="ha${i}"
        value="${esc(accountName(r.account))}"
        list="hc-list"
        aria-label="Account ${i+1}"
        autocomplete="off" required>`,

      `<textarea rows="1"
        id="hd${i}"
        aria-label="Details ${i+1}">${esc(r.details)}</textarea>`,

      ...["out","in"].map(k=>

        `<input id="h${k}${i}"
          type="number"
          min="0"
          step="0.01"
          class="cash-${k}"
          inputmode="decimal"
          aria-label="${k==="out"?"Banam":"Jama"} ${i+1}"
          value="${r[k]||""}"
          placeholder="0">`
      ),

      `<button type="button"
        class="btn delete"
        id="del${i}">
        Delete Row
      </button>`
    ]);


    content("EDIT CASH BOOK - "+date(b.date),`

      <style>

        #hc-form .table-wrap{
          max-height:55vh;
          overflow:auto;
        }

        #hc-form table{
          min-width:780px;
          width:100%;
        }

        #hc-form th{
          position:sticky;
          top:0;
          z-index:1;
        }

        #hc-form td{
          padding:4px;
        }

        #hc-form input,
        #hc-form textarea{
          width:100%;
          box-sizing:border-box;
          font-size:15px;
          padding:7px;
        }

        #hc-form input[type=number]{
          min-width:100px;
          text-align:right;
        }

        #hc-form .cash-out{
          color:#c52323!important;
        }

        #hc-form .cash-in{
          color:#15743a!important;
        }

        #hc-form td button{
          white-space:nowrap;
          padding:8px 10px;
        }

        #hc-form tr.pending td{
          background:#fff0ee!important;
        }

        #hc-form tr.pending input,
        #hc-form tr.pending textarea{
          opacity:.65;
          text-decoration:line-through;
        }

        @media(max-width:720px){

          #hc-form table,
          #hc-form tbody{
            display:block;
            min-width:0!important;
          }

          #hc-form thead{
            display:none;
          }

          #hc-form tr{
            display:grid;
            grid-template-columns:1fr 1fr;
            padding:6px;
            border-bottom:1px solid #94a3b8;
          }

          #hc-form td{
            display:block;
            min-width:0;
            border:none;
            text-align:left;
          }

          #hc-form td:nth-child(2),
          #hc-form td:nth-child(3){
            grid-column:1/-1;
          }

          #hc-form td:first-child:before{
            content:"Entry ";
          }

          #hc-form td:last-child{
            grid-row:1;
            grid-column:2;
            text-align:right;
          }

          #hc-form td:nth-child(4):before{
            content:"Banam";
            color:#c52323;
          }

          #hc-form td:nth-child(5):before{
            content:"Jama";
            color:#15743a;
          }

          #hc-form input,
          #hc-form textarea{
            min-width:0!important;
            font-size:16px;
          }
        }

      </style>


      <form id="hc-form">

        <datalist id="hc-list">
          ${options}
        </datalist>

        ${table(
          [
            "#",
            "Account Name",
            "Details",
            "Banam",
            "Jama",
            "Action"
          ],
          fields
        )}

        <p id="hc-sum" aria-live="polite"></p>

        <div class="actions">

          <button type="submit" class="save">
            Update Cash Book
          </button>

          <button type="button" id="hc-cancel">
            Cancel
          </button>

        </div>

      </form>
    `);


    const form=$("hc-form");

    const amount=id=>Number($(id).value);


    function totals(){

      let out=0;
      let incoming=0;

      b.rows.forEach((r,i)=>{

        if(removed.has(i))return;

        out+=Math.round(
          amount("hout"+i)*100
        );

        incoming+=Math.round(
          amount("hin"+i)*100
        );
      });

      const balance=round(
        b.legacyHeader.previous+
        (incoming-out)/100
      );

      $("hc-sum").innerHTML=

        '<b class="negative">Banam '+
        fmt(out/100)+

        '</b> | <b class="positive">Jama '+
        fmt(incoming/100)+

        '</b> | Day balance '+
        fmt(balance)+

        (removed.size
          ?' | Pending deletion: '+removed.size
          :'');

      return {

        ...b.legacyHeader,

        banam:out/100,

        jama:incoming/100,

        balance
      };
    }


    /* DELETE ROW AND UNDO */

    b.rows.forEach((r,i)=>{

      const btn=$("del"+i);

      btn.onclick=()=>{

        const drop=!removed.has(i);

        if(drop && removed.size===b.rows.length-1)

          return alert(
            "Keep at least one row in this cash book."
          );

        if(drop)
          removed.add(i);
        else
          removed.delete(i);

        for(const key of [
          "ha","hd","hout","hin"
        ])

          $(key+i).disabled=drop;

        btn.closest("tr")
          .classList.toggle("pending",drop);

        btn.className=drop
          ?"btn"
          :"btn delete";

        btn.textContent=drop
          ?"Undo"
          :"Delete Row";

        totals();
      };
    });


    form.oninput=e=>{

      const m=/^h(out|in)([0-9]+)$/
        .exec(e.target.id);

      if(m && Number(e.target.value)>0)

        $(m[1]==="out"
          ?"hin"+m[2]
          :"hout"+m[2]
        ).value="";

      totals();
    };


    totals();


    $("hc-cancel").onclick=()=>cashForm(b.id);


    form.onsubmit=e=>{

      e.preventDefault();

      const changes=[];
      const rows=[];
      const deletes=[];


      for(const [i,r] of b.rows.entries()){

        if(removed.has(i)){

          changes.push({

            row:i+1,

            before:r,

            after:null,

            action:"delete"
          });

          deletes.push(

            "#"+(i+1)+" "+

            accountName(r.account)+" - "+

            (r.out
              ?"Banam "+fmt(r.out)
              :"Jama "+fmt(r.in))
          );

          continue;
        }

        const a=names.get(
          $("ha"+i).value.trim().toLowerCase()
        );

        const out=amount("hout"+i);

        const incoming=amount("hin"+i);

        if(!a)

          return alert(
            "Select a valid account in row "+(i+1)
          );

        if(window.mkbMigration20 && a.id==="cash")

          return alert(
            "Cash in Hand cannot be used in this imported journal."
          );

        if(![out,incoming].every(
          n=>Number.isFinite(n)&&n>=0
        ) || (out>0)===(incoming>0))

          return alert(
            "Enter either Banam or Jama in row "+(i+1)
          );

        const details=$("hd"+i).value;

        const next={

          ...r,

          account:a.id,

          details,

          out,

          in:incoming
        };

        rows.push(next);

        if(
          a.id!==r.account ||
          details!==r.details ||
          out!==r.out ||
          incoming!==r.in
        )

          changes.push({

            row:i+1,

            before:r,

            after:next
          });
      }


      if(!rows.length)
        return alert("Keep at least one row.");

      if(!changes.length)
        return alert("No changes.");


      const h=totals();


      const log=changes.map(c=>

        (c.after?"Edit #":"Delete #")+c.row

      ).join(", ");


      const warning=

        h.balance!==b.legacyHeader.balance

        ?"\nDay balance changed from "+

          fmt(b.legacyHeader.balance)+

          " to "+fmt(h.balance)+

          ". Check both sides."

        :"";


      const review=deletes.length

        ?"\nDelete these rows?\n"+
          deletes.join("\n")

        :"";


      if(!confirm(

        "Update "+date(b.date)+"?\n"+

        log+review+"\n"+

        $("hc-sum").textContent+

        warning

      ))return;


      const ok=changeData(

        "Cash Book corrected "+b.date+
        " - "+log,

        ()=>{

          if(JSON.stringify(find(b.id))!==snapshot)

            throw Error(
              "Record changed. Reopen it."
            );

          const next={

            ...b,

            rows,

            legacyHeader:h,

            mkbEdits:[

              ...(b.mkbEdits||[]),

              {
                at:new Date().toISOString(),
                changes
              }
            ]
          };

          const cash=db.cash.map(x=>
            x.id===b.id?next:x
          );

          validateBackup({...db,cash});

          db.cash=cash;
        }
      );


      if(ok){

        cashForm(b.id);

        alert("Cash Book updated on this device.");
      }
    };
  }

})();
