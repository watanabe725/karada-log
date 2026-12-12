"use strict";

const $ = id => document.getElementById(id);
const kinds = {
  meal: { title: "食事", fields: [
    ["category", "食事の種類", ["朝食", "昼食", "夕食", "間食"], true],
    ["note", "食べたもの", "textarea", true]
  ] },
  activity: { title: "運動", fields: [
    ["activity", "運動の種類", "text", true],
    ["minutes", "時間（分）", "minutes", true]
  ] },
  measurement: { title: "日々の測定", fields: [
    ["time", "測った時刻", "time", true],
    ["timing", "食事との関係", ["", "食前", "食後", "起床時", "就寝前", "その他"]],
    ["name", "測定項目", "text", true],
    ["value", "数値", "decimal", true],
    ["unit", "単位", "text", true],
    ["note", "メモ", "textarea"]
  ] },
  lab: { title: "病院での検査", fields: [
    ["name", "検査項目", "text", true],
    ["value", "数値", "decimal", true],
    ["unit", "単位", "text"],
    ["note", "メモ", "textarea"]
  ] }
};

function localDate(date = new Date()) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map(part => String(part).padStart(2, "0")).join("-");
}

function shiftedDate(value, days) {
  const date = new Date(value + "T12:00:00");
  date.setDate(date.getDate() + days);
  return localDate(date);
}

const database = new Promise((resolve, reject) => {
  const request = indexedDB.open("karada-log", 1);
  request.onupgradeneeded = () => request.result.createObjectStore("records", { keyPath: "id" });
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

async function transaction(mode, operation) {
  const db = await database;
  return new Promise((resolve, reject) => {
    const transaction = db.transaction("records", mode);
    transaction.oncomplete = () => resolve(result?.result);
    transaction.onabort = () => reject(transaction.error);
    const result = operation(transaction.objectStore("records"));
  });
}

const allRecords = () => transaction("readonly", store => store.getAll());

function element(tag, content, className) {
  const item = document.createElement(tag);
  if (content) item.textContent = content;
  if (className) item.className = className;
  return item;
}

function button(label, callback, className) {
  const item = element("button", label, className);
  item.addEventListener("click", callback);
  return item;
}

function entryCard(record, history) {
  const item = element("article", "", "entry");
  const prefix = history ? kinds[record.kind].title + " ・ " : "";
  const values = record.values;
  let label;
  switch (record.kind) {
    case "meal": label = values.category; break;
    case "activity": label = values.activity + " ・ " + values.minutes + "分"; break;
    default: label = [values.name, values.value, values.unit].filter(Boolean).join(" ");
  }
  const head = element("div", "", "entry-head");
  head.append(element("strong", prefix + label));
  if (!history) {
    const actions = element("div", "", "actions");
    actions.append(button("編集", () => openEditor(record.kind, record), "quiet"),
      button("削除", () => removeRecord(record), "quiet danger"));
    head.append(actions);
  }
  item.append(head);
  const time = [values.time, values.timing].filter(Boolean).join(" ・ ");
  if (time) item.append(element("small", time));
  if (values.note) item.append(element("p", values.note));
  return item;
}

let view = "day";
let latestRefresh = 0;
async function render(message = "") {
  const refresh = ++latestRefresh;
  try {
    const records = (await allRecords()).sort((a, b) =>
      b.date.localeCompare(a.date) || (a.values.time || "").localeCompare(b.values.time || ""));
    if (refresh !== latestRefresh) return;
    $("status").textContent = message;
    const container = $("records");
    container.replaceChildren();
    if (view === "day") {
      for (const [kind, config] of Object.entries(kinds)) {
        const card = element("section", "", "card");
        const head = element("div", "", "card-head");
        head.append(element("h2", config.title), button(config.title + "を追加", () => openEditor(kind)));
        card.append(head);
        const entries = records.filter(record => record.kind === kind && record.date === $("date").value);
        if (!entries.length) card.append(element("p", "記録はありません", "empty"));
        for (const entry of entries) card.append(entryCard(entry, false));
        container.append(card);
      }
      return;
    }
    const from = $("from").value;
    const to = $("to").value;
    if (!from || !to || from > to) {
      container.append(element("p", "開始日と終了日を確認してください。"));
      return;
    }
    const groups = new Map();
    for (const entry of records.filter(record => record.date >= from && record.date <= to)) {
      if (!groups.has(entry.date)) {
        const group = element("section", "", "history-day");
        group.append(element("h2", entry.date.replaceAll("-", "/")));
        groups.set(entry.date, group);
        container.append(group);
      }
      groups.get(entry.date).append(entryCard(entry, true));
    }
    if (!groups.size) container.append(element("p", "この期間に記録はありません。", "empty"));
  } catch {
    $("status").textContent = "記録を読み込めませんでした。ブラウザーの設定をご確認ください。";
  }
}

let editing;
function openEditor(kind, record) {
  editing = { kind, id: record?.id };
  $("editor-title").textContent = kinds[kind].title + (record ? "を編集" : "を追加");
  $("edit-error").textContent = "";
  $("entry").elements.date.value = record?.date || $("date").value || localDate();
  $("fields").replaceChildren();
  for (const [name, title, type, required] of kinds[kind].fields) {
    const label = element("label", title);
    let input;
    if (Array.isArray(type)) {
      input = element("select");
      for (const value of type) input.add(new Option(value || "選択しない", value));
    } else {
      input = element(type === "textarea" ? "textarea" : "input");
      if (type === "time") input.type = "time";
      if (type === "decimal" || type === "minutes") {
        input.inputMode = type === "decimal" ? "decimal" : "numeric";
        input.pattern = type === "decimal" ? "[+\\-]?[0-9]+([.][0-9]+)?" : "[1-9][0-9]*";
      }
      input.maxLength = type === "textarea" ? 2000 : 120;
    }
    input.name = name;
    input.required = Boolean(required);
    if (record) input.value = record.values[name];
    label.append(input);
    $("fields").append(label);
  }
  $("editor").showModal();
}

function validDate(date) {
  if (typeof date !== "string" || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date)) return false;
  const parsed = new Date(date + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

function normalize(record) {
  if (!record || typeof record.id !== "string" || !/^[0-9a-f-]{36}$/i.test(record.id) ||
      !validDate(record.date) || !Object.hasOwn(kinds, record.kind) || !record.values) throw new Error();
  const values = {};
  for (const [name, , type, required] of kinds[record.kind].fields) {
    const value = record.values[name];
    if (typeof value !== "string" || value.length > (type === "textarea" ? 2000 : 120) ||
        (required && !value.trim()) || (Array.isArray(type) && !type.includes(value)) ||
        (type === "minutes" && !/^[1-9][0-9]*$/.test(value)) ||
        (type === "decimal" && !/^[+-]?[0-9]+(\.[0-9]+)?$/.test(value)) ||
        (type === "time" && !/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(value))) throw new Error();
    values[name] = value;
  }
  return { id: record.id, date: record.date, kind: record.kind, values };
}

$("entry").addEventListener("submit", async event => {
  event.preventDefault();
  $("save").disabled = true;
  try {
    const data = new FormData(event.currentTarget);
    const date = data.get("date");
    const { kind, id } = editing;
    const values = Object.fromEntries(kinds[kind].fields.map(([name]) => [name, data.get(name).trim()]));
    const record = normalize({ id: id || crypto.randomUUID(), date, kind, values });
    await transaction("readwrite", store => store.put(record));
    $("editor").close();
    $("date").value = date;
    show("day", "保存しました。");
  } catch {
    $("edit-error").textContent = "保存できませんでした。入力内容をご確認ください。";
  } finally {
    $("save").disabled = false;
  }
});

async function removeRecord(record) {
  if (!confirm("この記録を削除しますか？")) return;
  try {
    await transaction("readwrite", store => store.delete(record.id));
    render("削除しました。");
  } catch {
    $("status").textContent = "削除できませんでした。";
  }
}

$("backup").onclick = () => {
  $("backup-status").textContent = "";
  $("backup-dialog").showModal();
};
$("cancel").onclick = () => $("editor").close();
$("export").onclick = async () => {
  try {
    const contents = JSON.stringify({ version: 1, records: await allRecords() });
    const url = URL.createObjectURL(new Blob([contents], { type: "application/json" }));
    const link = element("a");
    link.href = url;
    link.download = "karada-log-" + localDate() + ".json";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    $("backup-status").textContent = "ダウンロード先をご確認ください。";
  } catch {
    $("backup-status").textContent = "書き出しに失敗しました。";
  }
};

$("import").onchange = async event => {
  const input = event.currentTarget;
  const file = input.files[0];
  input.value = "";
  if (!file) return;
  input.disabled = true;
  try {
    if (file.size > 20_000_000) throw new Error();
    const backup = JSON.parse(await file.text());
    if (backup.version !== 1 || !Array.isArray(backup.records)) throw new Error();
    const records = backup.records.map(normalize);
    if (!confirm(records.length + "件を取り込みます。同じ記録IDはファイルの内容で上書きします。")) return;
    await transaction("readwrite", store => {
      for (const record of records) store.put(record);
    });
    $("backup-status").textContent = records.length + "件を取り込みました。";
    render();
  } catch {
    $("backup-status").textContent = "取り込めませんでした。書き出したバックアップをご確認ください。";
  } finally {
    input.disabled = false;
  }
};

function show(next, message = "") {
  view = next;
  const daily = view === "day";
  $("day").setAttribute("aria-pressed", daily);
  $("history").setAttribute("aria-pressed", !daily);
  $("day-controls").hidden = !daily;
  $("range-controls").hidden = daily;
  $("heading").textContent = daily ? ($("date").value === localDate() ? "今日の記録" : "日ごとの記録") : "期間で見る";
  render(message);
}

$("date").value = localDate();
$("to").value = localDate();
$("from").value = shiftedDate(localDate(), -6);
$("day").onclick = () => show("day");
$("history").onclick = () => show("history");
$("today").onclick = () => {
  $("date").value = localDate();
  show("day");
};
for (const [id, offset] of [["prev", -1], ["next", 1]]) {
  $(id).onclick = () => {
    $("date").value = shiftedDate($("date").value || localDate(), offset);
    show("day");
  };
}
for (const id of ["date", "from", "to"]) $(id).onchange = () => show(view);

show("day");
if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});
