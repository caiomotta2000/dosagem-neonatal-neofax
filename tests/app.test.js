/* Testes da lógica de segurança do app.js (validação de entrada e dose máxima
 * absoluta), sem navegador: stubs mínimos de DOM + vm do Node.
 * Rodar da raiz do repositório:  node tests/app.test.js
 */
"use strict";
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");
const APP_JS = fs.readFileSync(path.join(ROOT, "app.js"), "utf8");

class El {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.children = [];
    this._text = "";
    this.attrs = {};
    this.listeners = {};
    this._cls = new Set();
    this.hidden = false;
    this.value = "";
    this.open = false;
    const self = this;
    this.classList = {
      add: (...cs) => cs.forEach((c) => self._cls.add(c)),
      remove: (...cs) => cs.forEach((c) => self._cls.delete(c)),
      contains: (c) => self._cls.has(c),
    };
  }
  set className(v) { this._cls = new Set(String(v || "").split(/\s+/).filter(Boolean)); }
  get className() { return [...this._cls].join(" "); }
  set textContent(v) { this.children = []; this._text = v == null ? "" : String(v); }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(""); }
  set innerHTML(v) { if (v !== "") throw new Error("stub: innerHTML só aceita ''"); this.children = []; this._text = ""; }
  get innerHTML() { return ""; }
  append(...nodes) { nodes.forEach((n) => this.children.push(typeof n === "string" ? { textContent: n } : n)); }
  prepend(...nodes) { nodes.reverse().forEach((n) => this.children.unshift(typeof n === "string" ? { textContent: n } : n)); }
  setAttribute(k, v) { this.attrs[k] = String(v); if (k === "id") this.id = String(v); }
  getAttribute(k) { return this.attrs[k]; }
  addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); }
  dispatch(t, ev) {
    const e = Object.assign({ preventDefault() {} }, ev || {});
    (this.listeners[t] || []).forEach((fn) => fn(e));
  }
  focus() { this.focused = true; }
  blur() { this.focused = false; }
  scrollIntoView() {}
  querySelectorAll(sel) {
    const role = (sel.match(/\[role=([^\]]+)\]/) || [])[1];
    const out = [];
    const walk = (n) => (n.children || []).forEach((c) => {
      if (c instanceof El) { if (!role || c.attrs.role === role) out.push(c); walk(c); }
    });
    walk(this);
    return out;
  }
  findAll(tag) {
    const out = [];
    const walk = (n) => (n.children || []).forEach((c) => {
      if (c instanceof El) { if (c.tagName === tag) out.push(c); walk(c); }
    });
    walk(this);
    return out;
  }
}

function makeApp(data) {
  const ids = ["drug", "drug-list", "wt", "pna", "gaw", "gad", "results", "pma",
    "panel", "bar", "bar-txt", "bar-btn", "done", "alerts"];
  const els = {};
  ids.forEach((id) => { els[id] = new El("div"); els[id].id = id; });
  els["drug-list"].hidden = true;
  els.bar.hidden = true;
  const document = {
    getElementById: (id) => els[id] || null,
    createElement: (tag) => new El(tag),
    createDocumentFragment: () => new El("#fragment"),
    createTextNode: (t) => ({ textContent: String(t) }),
  };
  function Option(text, value) { this.text = text; this.value = value == null ? text : value; this.textContent = text; }
  const sandbox = {
    window: { NEOFAX_DATA: data, scrollTo() {} },
    document, Option, console, setTimeout, clearTimeout,
  };
  vm.createContext(sandbox);
  vm.runInContext(APP_JS, sandbox, { filename: "app.js" });
  return {
    els,
    set(id, value) { els[id].value = value; els[id].dispatch("input"); },
    choose(name) {
      els.drug.value = name;
      els.drug.dispatch("input");
      els.drug.dispatch("keydown", { key: "Enter" });
    },
    text() { return els.results.textContent; },
    alerts() { return els.alerts.textContent; },
  };
}

function drug(name, doses, freq, maxabs) {
  return [{
    name, pages: [1, 2], refs: {}, concs: [], admin: [],
    items: [
      { type: "heading", text: "Usual dosage", page: 1 },
      { type: "dose", text: "Test dose text.", page: 1, refs: [], doses, freq: freq || undefined, maxabs: maxabs || undefined },
    ],
  }];
}
const DOSE10 = [{ lo: 10, unit: "mg", per: "dose", txt: "10 mg/kg/dose" }];

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log("ok -", name);
}

/* Fluxo normal conhecido (baseline): gentamicina 4 mg/kg/dose × 3,2 kg = 12,8 mg */
test("gentamicina 3,2 kg continua calculando 12,8 mg", () => {
  const data = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "neofax_dose.json"), "utf8"));
  const app = makeApp(data);
  app.set("wt", "3,2"); app.set("gaw", "32"); app.set("gad", "0"); app.set("pna", "5");
  app.choose("Gentamicin");
  assert.ok(app.text().includes("12,8 mg"), "esperava 12,8 mg nos resultados");
  assert.ok(!app.alerts().includes("fora da faixa"), "sem alerta de peso para 3,2 kg");
});

test("peso 32 é retido com sugestão de 3,2 kg e sem cálculo numérico", () => {
  const app = makeApp(drug("TestDrug", DOSE10));
  app.choose("TestDrug");
  app.set("wt", "32");
  assert.ok(app.alerts().includes("3,2 kg"), "alerta sugere 3,2 kg: " + app.alerts());
  assert.ok(app.alerts().includes("cálculo foi retido"), "alerta diz que reteve o cálculo");
  assert.ok(!app.text().includes("320 mg"), "não mostra dose calculada com 32 kg");
  assert.ok(app.text().includes("10 mg/kg/dose"), "mostra a dose por kg sem o total");
  assert.strictEqual(app.els.panel.hidden, false, "painel não colapsa escondendo o aviso");
});

test("peso 3200 sugere gramas (3.200 g = 3,2 kg)", () => {
  const app = makeApp(drug("TestDrug", DOSE10));
  app.choose("TestDrug");
  app.set("wt", "3200");
  assert.ok(app.alerts().includes("3.200 g"), "alerta sugere gramas: " + app.alerts());
  assert.ok(!app.text().includes("32.000 mg"), "não calcula com 3200 kg");
});

test("peso incomum confirmado explicitamente volta a calcular", () => {
  const app = makeApp(drug("TestDrug", DOSE10));
  app.choose("TestDrug");
  app.set("wt", "32");
  const btn = app.els.alerts.findAll("BUTTON")[0];
  assert.ok(btn, "há botão de confirmação do peso");
  btn.dispatch("click");
  assert.ok(app.text().includes("320 mg"), "após confirmar, calcula com 32 kg");
  // mudar o peso invalida a confirmação anterior
  app.set("wt", "33");
  assert.ok(app.alerts().includes("cálculo foi retido"), "novo peso incomum exige nova confirmação");
  assert.ok(!app.text().includes("330 mg"), "não calcula 33 kg sem confirmar");
});

test("peso normal 3,2 calcula sem alerta", () => {
  const app = makeApp(drug("TestDrug", DOSE10));
  app.choose("TestDrug");
  app.set("wt", "3,2");
  assert.ok(app.text().includes("32 mg"));
  assert.strictEqual(app.alerts(), "");
});

test("dias de IG > 6 são sinalizados e a IPM não é calculada", () => {
  const app = makeApp(drug("TestDrug", DOSE10));
  app.set("wt", "3,2"); app.set("gaw", "32"); app.set("gad", "10"); app.set("pna", "5");
  app.choose("TestDrug");
  assert.ok(app.alerts().includes("Dias da IG"), "alerta de dias da IG: " + app.alerts());
  assert.ok(app.els.pma.textContent.includes("informe IG e IPN"), "IPM não calculada com IG inválida");
});

test("IG impossível, IG não inteira e IPN absurda são sinalizadas", () => {
  const app = makeApp(drug("TestDrug", DOSE10));
  app.choose("TestDrug");
  app.set("gaw", "320");
  assert.ok(app.alerts().includes("IG (semanas)"), "IG 320 sinalizada");
  app.set("gaw", "32,5");
  assert.ok(app.alerts().includes("IG (semanas)"), "IG 32,5 sinalizada");
  app.set("gaw", "32");
  app.set("pna", "400");
  assert.ok(app.alerts().includes("pós-natal"), "IPN 400 sinalizada");
  app.set("pna", "5,5");
  assert.ok(app.alerts().includes("pós-natal"), "IPN não inteira sinalizada");
});

test("dose acima do máximo absoluto por dose gera alerta visível, sem limitar", () => {
  const app = makeApp(drug("TestDrug", DOSE10, null, [{ txt: "maximum 25 mg/dose" }]));
  app.choose("TestDrug");
  app.set("wt", "3,2"); // 10 mg/kg × 3,2 kg = 32 mg > 25 mg
  assert.ok(app.text().includes("Acima da dose máxima absoluta"), "alerta no cartão");
  assert.ok(app.text().includes("32 mg") && app.text().includes("25 mg"), "mostra calculado × máximo");
  assert.ok(app.text().includes("NÃO foi limitada"), "deixa claro que não limitou");
});

test("dose abaixo do máximo absoluto não gera alerta", () => {
  const app = makeApp(drug("TestDrug", DOSE10, null, [{ txt: "maximum 25 mg/dose" }]));
  app.choose("TestDrug");
  app.set("wt", "2"); // 20 mg < 25 mg
  assert.ok(app.text().includes("20 mg"));
  assert.ok(!app.text().includes("Acima da dose máxima absoluta"));
});

test("máximo absoluto diário é comparado com o total do dia (via frequência)", () => {
  const app = makeApp(drug("TestDrug", DOSE10, { h: 8, txt: "every 8 hours" }, [{ txt: "maximum 80 mg/day" }]));
  app.choose("TestDrug");
  app.set("wt", "3,2"); // 32 mg/dose × 3 doses/dia = 96 mg/dia > 80
  assert.ok(app.text().includes("Acima da dose máxima absoluta"), "alerta diário");
  assert.ok(app.text().includes("96 mg/dia") && app.text().includes("80 mg/dia"), "calculado × máximo por dia");
});

test("máximo sem período é ambíguo: mantém o texto, sem comparação inventada", () => {
  const app = makeApp(drug("TestDrug", DOSE10, null, [{ txt: "maximum 25 mg" }]));
  app.choose("TestDrug");
  app.set("wt", "3,2");
  assert.ok(!app.text().includes("Acima da dose máxima absoluta"), "sem alerta inventado");
  assert.ok(app.text().includes("Máximo absoluto: maximum 25 mg"), "texto original preservado");
});

/* Busca em português: monografias em inglês, consulta em PT-BR. */
function searchApp() {
  const data = [].concat(
    drug("Gentamicin", DOSE10), drug("Vancomycin", DOSE10),
    drug("Caffeine Citrate", DOSE10), drug("Morphine", DOSE10),
    drug("Epinephrine", DOSE10), drug("Norepinephrine", DOSE10),
    drug("Acetaminophen", DOSE10),
    drug("Ampicillin", DOSE10), drug("Furosemide", DOSE10),
    drug("Calcium Gluconate", DOSE10), drug("Sodium Bicarbonate", DOSE10),
  );
  const app = makeApp(data);
  app.suggestions = (q) => {
    app.els.drug.value = q;
    app.els.drug.dispatch("input");
    return app.els["drug-list"].children.map((li) => li.textContent);
  };
  return app;
}

test("busca aceita nome completo em português", () => {
  const app = searchApp();
  assert.deepStrictEqual(app.suggestions("gentamicina"), ["Gentamicin"]);
  assert.deepStrictEqual(app.suggestions("vancomicina"), ["Vancomycin"]);
  assert.deepStrictEqual(app.suggestions("cafeína"), ["Caffeine Citrate"]);
  assert.deepStrictEqual(app.suggestions("morfina"), ["Morphine"]);
  assert.deepStrictEqual(app.suggestions("ampicilina"), ["Ampicillin"]);
  assert.deepStrictEqual(app.suggestions("furosemida"), ["Furosemide"]);
});

test("busca aceita sinônimos em português e termos fora de ordem", () => {
  const app = searchApp();
  assert.deepStrictEqual(app.suggestions("adrenalina"), ["Epinephrine"]);
  assert.deepStrictEqual(app.suggestions("paracetamol"), ["Acetaminophen"]);
  assert.deepStrictEqual(app.suggestions("gluconato de cálcio"), ["Calcium Gluconate"]);
  assert.deepStrictEqual(app.suggestions("bicarbonato de sódio"), ["Sodium Bicarbonate"]);
});

test("busca em inglês e por prefixo continua funcionando; lixo não casa", () => {
  const app = searchApp();
  assert.deepStrictEqual(app.suggestions("genta"), ["Gentamicin"]);
  assert.deepStrictEqual(app.suggestions("Gentamicin"), ["Gentamicin"]);
  assert.deepStrictEqual(app.suggestions("vanco"), ["Vancomycin"]);
  assert.ok(app.suggestions("xyzabc")[0].startsWith("Nenhum medicamento encontrado nesta coleção"));
});

test("Enter após digitar em português escolhe a monografia certa", () => {
  const app = searchApp();
  app.set("wt", "3,2");
  app.choose("gentamicina");
  assert.strictEqual(app.els.drug.value, "Gentamicin");
  assert.ok(app.text().includes("32 mg"), "dose calculada após escolha em português");
});

test("medicamento fora da coleção gera aviso explícito, não silêncio", () => {
  const app = searchApp();
  for (const q of ["dopamina", "ondansetrona", "dexametasona", "propofol"]) {
    const s = app.suggestions(q);
    assert.strictEqual(s.length, 1, q);
    assert.ok(s[0].includes("não está nesta coleção"), q + ": " + s[0]);
    assert.ok(s[0].includes("não significa dose zero"), q);
  }
});

console.log(`\n${passed} testes passaram.`);
