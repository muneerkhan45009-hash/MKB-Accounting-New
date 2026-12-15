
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
