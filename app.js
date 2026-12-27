
      (function () {
        const NEOFAX = (function () {
          try { return (window.NEOFAX_DATA || []); } catch (e) { return []; }
        })();
        const $ = (id) => document.getElementById(id);
        function el(tag, cls, text) {
          const e = document.createElement(tag);
          if (cls) e.className = cls;
          if (text != null) e.textContent = text;
          return e;
        }
        const norm = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
        function fmt(x) {
          if (x == null || !isFinite(x)) return "—";
          const a = Math.abs(x);
          const o = a !== 0 && a < 1 ? { maximumSignificantDigits: 3 } : { maximumFractionDigits: 3 };
          return x.toLocaleString("pt-BR", o);
        }
        function rng(a, b) {
          return b != null && fmt(b) !== fmt(a) ? fmt(a) + "–" + fmt(b) : fmt(a);
        }
        function num(v) {
          v = String(v).trim().replace(",", ".");
          if (v === "") return null;
          const n = Number(v);
          return isFinite(n) && n >= 0 ? n : null;
        }

        const drugIn = $("drug"), list = $("drug-list"), wtIn = $("wt"), pnaIn = $("pna"), gawIn = $("gaw"), gadIn = $("gad"), out = $("results"), pmaOut = $("pma");
        const panel = $("panel"), bar = $("bar"), barTxt = $("bar-txt"), barBtn = $("bar-btn"), doneBtn = $("done"), alertsBox = $("alerts");
        const nameCount = {};
        NEOFAX.forEach((d) => (nameCount[d.name] = (nameCount[d.name] || 0) + 1));
        const labelOf = (d) => (nameCount[d.name] > 1 ? `${d.name} (p. ${d.pages[0]})` : d.name);
        /* Busca também em português: as monografias estão em inglês, então
         * reduzimos consulta e nome a uma forma canônica comum (sem acento,
         * ph→f, th→t, ch→c, y→i, k→c, letras dobradas colapsadas e vogal
         * final a/e/o removida). Assim "gentamicina", "vancomicina",
         * "cafeína" e "morfina" casam com Gentamicin, Vancomycin, Caffeine
         * e Morphine. Nomes que divergem de verdade (adrenalina ×
         * epinephrine, paracetamol × acetaminophen…) vão no dicionário. */
        const SYN = {
          adrenalina: "epinefrin", noradrenalina: "norepinefrin",
          paracetamol: "acetaminofen", salbutamol: "albuterol",
          sodio: "sodium", potassio: "potassium", calcio: "calcium",
          magnesio: "magnesium", zinco: "zinc", ferro: "iron",
          glicose: "glucos", cloranfenicol: "cloramfenicol",
          cloreto: "clorid", imunoglobulina: "globulin",
          eritropoetina: "epoetin", prostaglandina: "alprostadil",
          anfotericina: "amfotericin", nitroprussiato: "nitroprusid",
          folinato: "leucovorin", vecuronio: "vecuronium",
          rocuronio: "rocuronium", pancuronio: "pancuronium",
          atracurio: "atracurium", cisatracurio: "cisatracurium",
        };
        function canon(s) {
          return norm(s).split(/[^a-z0-9]+/).filter((t) => t && !["de", "da", "do", "e"].includes(t)).map((t) => {
            if (SYN[t]) return SYN[t];
            t = t.replace(/ph/g, "f").replace(/th/g, "t").replace(/ch/g, "c")
              .replace(/y/g, "i").replace(/k/g, "c").replace(/(.)\1+/g, "$1")
              .replace(/^e(?=s[bcdfgjlmnprstvxz])/, "");
            return t.length > 3 ? t.replace(/[aeo]$/, "") : t;
          }).join(" ");
        }
        const index = NEOFAX.map((d, i) => {
          const c = canon(labelOf(d)), toks = c.split(" ");
          /* Apelidos de classe/nome genérico em português. */
          if (toks.some((t) => t.includes("actant"))) toks.push("surfactant");
          if (/^vitamin k/.test(norm(labelOf(d)))) toks.push("fitomenadion");
          return { i, n: norm(labelOf(d)), c, toks };
        }).sort((a, b) => a.n.localeCompare(b.n));
        let current = null, matches = [], active = -1;
        function collapse(c) {
          panel.hidden = c;
          bar.hidden = !c;
          barBtn.setAttribute("aria-expanded", String(!c));
        }
        barBtn.addEventListener("click", () => { collapse(false); wtIn.focus(); });
        /* Não colapsa o painel escondendo erro de digitação ou peso retido. */
        const canCollapse = () => { const p = patient(); return !p.errors.length && !(p.wtHeld && !p.wtHeld.confirmed); };
        doneBtn.addEventListener("click", () => { if (!canCollapse()) { render(); return; } collapse(true); window.scrollTo({ top: 0 }); });
        [wtIn, pnaIn, gawIn, gadIn].forEach((i) => i.addEventListener("keydown", (e) => { if (e.key === "Enter" && current && canCollapse()) { i.blur(); collapse(true); } }));
        function updBar(p) {
          const sd = (w, d) => `${w}s${d ? d + "d" : ""}`;
          const wtBit = p.WT ? fmt(p.WT) + " kg" + (p.wtHeld ? " ⚠" : "") : p.wtRaw != null ? `peso ${fmt(p.wtRaw)} kg ⚠` : "peso ?";
          const bits = [current ? labelOf(current) : "Sem medicamento", wtBit, p.gw != null ? "IG " + sd(p.gw, p.gd) : "IG ?", p.PNA != null ? `IPN ${fmt(p.PNA)}d` : "IPN ?"];
          if (p.PMA != null) { const tot = Math.round(p.gw * 7 + p.gd + p.PNA); bits.push("IPM " + sd(Math.floor(tot / 7), tot % 7)); }
          barTxt.textContent = bits.join(" · ");
          doneBtn.hidden = !current;
        }

        /* ---------- type-ahead ---------- */
        /* Medicamentos comuns de UTI neonatal SEM monografia nesta coleção
         * do NeoFax 2026 (conferido no PDF em 27/12/2026: a coleção tem 335
         * monografias e essas drogas só aparecem citadas em outras). A busca
         * avisa explicitamente, para "não encontrado" não ser confundido
         * com dose zero nem com erro de grafia. */
        const AUSENTES = [
          "Dopamina", "Dobutamina", "Epinefrina (adrenalina)", "Dexametasona",
          "Enoxaparina", "Propofol", "Digoxina", "Ondansetrona",
          "Sulfametoxazol", "Trimetoprima", "Dexmedetomidina", "Tiopental",
          "Desmopressina", "Difenidramina", "Metotrexato", "Vincristina",
          "Doxorrubicina", "Ciclofosfamida", "Carboplatina", "Rituximabe",
          "Eritropoetina", "Glicose (dextrose)",
        ].map((nome) => ({ nome, c: canon(nome) }));
        function openList() {
          const q = norm(drugIn.value.trim()), qc = canon(q), qToks = qc.split(" ").filter(Boolean);
          /* Só prefixo de palavra: substring solta casaria "adrenalina"
           * (epinefrin) com Norepinephrine e "fentanil" com Remifentanil. */
          const score = (x) => !qc ? 0
            : x.c.startsWith(qc) ? 0
            : qToks.every((t) => x.toks.some((xt) => xt.startsWith(t))) ? 1
            : -1;
          matches = index.map((x) => ({ x, s: score(x) })).filter((m) => m.s >= 0)
            .sort((a, b) => a.s - b.s || a.x.n.localeCompare(b.x.n)).map((m) => m.x);
          matches = matches.slice(0, 40);
          list.innerHTML = "";
          active = matches.length ? 0 : -1;
          if (!matches.length) {
            const ausente = qc.length >= 4 && AUSENTES.find((a) =>
              a.c.startsWith(qc) || a.c.split(" ").some((t) => t.startsWith(qc)));
            list.append(el("li", "x-empty x-bad", ausente
              ? `⚠ ${ausente.nome} não está nesta coleção do NeoFax 2026 (${NEOFAX.length} monografias). Confira outra fonte — a ausência aqui não significa dose zero.`
              : `Nenhum medicamento encontrado nesta coleção do NeoFax 2026 (${NEOFAX.length} monografias). Confira a grafia ou outra fonte.`));
          }
          matches.forEach((m, k) => {
            const li = el("li", null, labelOf(NEOFAX[m.i]));
            li.id = "opt-" + k;
            li.setAttribute("role", "option");
            li.setAttribute("aria-selected", k === active ? "true" : "false");
            li.addEventListener("mousedown", (e) => e.preventDefault());
            li.addEventListener("click", () => choose(m.i));
            list.append(li);
          });
          list.hidden = false;
          drugIn.setAttribute("aria-expanded", "true");
        }
        function closeList() {
          list.hidden = true;
          drugIn.setAttribute("aria-expanded", "false");
        }
        function setActive(k) {
          const items = list.querySelectorAll("[role=option]");
          if (!items.length) return;
          active = (k + items.length) % items.length;
          items.forEach((li, j) => li.setAttribute("aria-selected", j === active ? "true" : "false"));
          items[active].scrollIntoView({ block: "nearest" });
          drugIn.setAttribute("aria-activedescendant", items[active].id);
        }
        function choose(i) {
          current = NEOFAX[i];
          drugIn.value = labelOf(current);
          closeList();
          drugIn.blur();
          render();
          if (patient().WT && canCollapse()) collapse(true);
          else if (!wtIn.value.trim()) wtIn.focus();
        }
        drugIn.addEventListener("input", openList);
        drugIn.addEventListener("focus", openList);
        drugIn.addEventListener("blur", () => setTimeout(closeList, 120));
        drugIn.addEventListener("keydown", (e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); if (list.hidden) openList(); else setActive(active + 1); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setActive(active - 1); }
          else if (e.key === "Enter") { e.preventDefault(); if (matches[active]) choose(matches[active].i); }
          else if (e.key === "Escape") closeList();
        });

        /* ---------- patient ---------- */
        /* Limites de plausibilidade (decisão para revisão clínica):
         * peso neonatal 0,3–10 kg; fora disso o cálculo fica retido até o
         * usuário confirmar explicitamente que o peso incomum está correto.
         * IG 20–45 semanas inteiras + 0–6 dias; IPN 0–365 dias inteiros.
         * Fora disso é tratado como erro de digitação e não é usado. */
        const LIM = { wtMin: 0.3, wtMax: 10, gaMin: 20, gaMax: 45, pnaMax: 365 };
        let wtConfirmedFor = null; // valor bruto do campo peso já confirmado
        function rawNum(input) {
          const raw = input.value.trim();
          if (raw === "") return { raw, n: null, empty: true, invalid: false };
          const n = num(raw);
          return { raw, n, empty: false, invalid: n == null };
        }
        function wtSuggestion(w) {
          if (w >= 100) return `Você quis dizer ${fmt(w)} g, ou seja, ${fmt(w / 1000)} kg?`;
          if (w > LIM.wtMax) return `Você quis dizer ${fmt(w / 10)} kg (vírgula decimal)?`;
          if (w * 10 >= LIM.wtMin && w * 10 <= LIM.wtMax) return `Confira a vírgula decimal — você quis dizer ${fmt(w * 10)} kg?`;
          return "Confira a digitação e a unidade (o campo é em kg).";
        }
        function patient() {
          const errors = [], invalid = {};
          const wR = rawNum(wtIn), gwR = rawNum(gawIn), gdR = rawNum(gadIn), pnaR = rawNum(pnaIn);
          let WT = null, wtHeld = null;
          if (wR.invalid || (!wR.empty && wR.n <= 0)) {
            errors.push("Peso inválido: use um número em kg, com vírgula decimal se precisar (ex.: 3,2).");
            invalid.wt = true;
          } else if (!wR.empty) {
            const w = wR.n;
            if (w >= LIM.wtMin && w <= LIM.wtMax) { WT = w; wtConfirmedFor = null; }
            else if (wtConfirmedFor === wR.raw) { WT = w; wtHeld = { w, confirmed: true }; }
            else wtHeld = { w, confirmed: false, suggestion: wtSuggestion(w) };
          }
          const gwOk = !gwR.empty && !gwR.invalid && Number.isInteger(gwR.n) && gwR.n >= LIM.gaMin && gwR.n <= LIM.gaMax;
          if (!gwR.empty && !gwOk) {
            errors.push(`IG (semanas) deve ser um número inteiro entre ${LIM.gaMin} e ${LIM.gaMax} — confira a digitação.`);
            invalid.gaw = true;
          }
          const gdOk = gdR.empty || (!gdR.invalid && Number.isInteger(gdR.n) && gdR.n >= 0 && gdR.n <= 6);
          if (!gdOk) {
            errors.push("Dias da IG devem ser um número inteiro de 0 a 6 (7 dias = mais 1 semana).");
            invalid.gad = true;
          }
          const gd = gdOk && !gdR.empty ? gdR.n : 0;
          const GA = gwOk && gdOk ? gwR.n + gd / 7 : null;
          const pnaOk = !pnaR.empty && !pnaR.invalid && Number.isInteger(pnaR.n) && pnaR.n >= 0 && pnaR.n <= LIM.pnaMax;
          if (!pnaR.empty && !pnaOk) {
            errors.push(`Idade pós-natal deve ser um número inteiro de dias entre 0 e ${LIM.pnaMax} — confira a digitação.`);
            invalid.pna = true;
          }
          const PNA = pnaOk ? pnaR.n : null;
          const PMA = GA == null || PNA == null ? null : GA + PNA / 7;
          return {
            WT, GA, PNA, PMA,
            gw: GA == null ? null : gwR.n, gd: GA == null ? null : gd,
            wtRaw: wR.empty || wR.invalid ? null : wR.n,
            wtHeld, errors, invalid,
          };
        }
        function renderAlerts(p) {
          if (!alertsBox) return;
          alertsBox.innerHTML = "";
          [[wtIn, "wt"], [gawIn, "gaw"], [gadIn, "gad"], [pnaIn, "pna"]]
            .forEach(([input, k]) => input.setAttribute("aria-invalid", String(!!p.invalid[k])));
          p.errors.forEach((msg) => alertsBox.append(el("p", "x-bad x-max", "⚠ " + msg)));
          if (p.wtHeld && !p.wtHeld.confirmed) {
            const box = el("div", "x-wtalert");
            box.setAttribute("role", "alert");
            box.append(el("p", "x-bad",
              `⚠ Peso de ${fmt(p.wtHeld.w)} kg está fora da faixa neonatal plausível (${fmt(LIM.wtMin)}–${fmt(LIM.wtMax)} kg) — o cálculo foi retido. ${p.wtHeld.suggestion} Corrija o peso ou confirme se estiver correto.`));
            const btn = el("button", "btn", `Confirmo: o peso é ${fmt(p.wtHeld.w)} kg mesmo`);
            btn.type = "button";
            btn.addEventListener("click", () => { wtConfirmedFor = wtIn.value.trim(); render(); });
            box.append(btn);
            alertsBox.append(box);
          } else if (p.wtHeld && p.wtHeld.confirmed) {
            alertsBox.append(el("p", "x-note",
              `Peso incomum confirmado: ${fmt(p.wtHeld.w)} kg (fora da faixa plausível de ${fmt(LIM.wtMin)}–${fmt(LIM.wtMax)} kg).`));
          }
        }
        function showPma(p) {
          if (p.PMA == null) {
            pmaOut.textContent = "IPM: informe IG e IPN";
            pmaOut.classList.add("is-empty");
            return;
          }
          const tot = Math.round(p.gw * 7 + p.gd + p.PNA);
          pmaOut.textContent = "IPM: " + Math.floor(tot / 7) + " sem + " + (tot % 7) + " d";
          pmaOut.classList.remove("is-empty");
        }

        /* ---------- conditions ---------- */
        const VARS = { GA: ["IG", "sem"], PMA: ["IPM", "sem"], PNA: ["IPN", "d"], WT: ["Peso", "kg"] };
        function evalCond(c, p) {
          const v = p[c.var];
          if (v == null) return null;
          if (c.min != null && (c.minInc ? v < c.min : v <= c.min)) return false;
          if (c.max != null && (c.maxInc ? v > c.max : v >= c.max)) return false;
          return true;
        }
        function interp(c) {
          const [l, u] = VARS[c.var] || [c.var, ""];
          if (c.min != null && c.max != null) return `${l} ${c.minInc ? "" : ">"}${fmt(c.min)} a ${c.maxInc ? "" : "<"}${fmt(c.max)} ${u}`;
          if (c.min != null) return `${l} ${c.minInc ? "≥" : ">"}${fmt(c.min)} ${u}`;
          if (c.max != null) return `${l} ${c.maxInc ? "≤" : "<"}${fmt(c.max)} ${u}`;
          return `${l} (qualquer)`;
        }

        /* ---------- dose math ---------- */
        const UNIT = { units: "unidades", unit: "unidade", "international units": "UI" };
        const U = (u) => UNIT[u] || u;
        const PER = { dose: "dose", day: "dia", hour: "h", minute: "min", week: "semana", month: "mês" };
        const KIND = { load: "Dose de ataque", max: "Dose máxima" };
        function freqInfo(f) {
          if (!f || !f.h) return null;
          const d1 = 24 / f.h, d2 = f.h2 ? 24 / f.h2 : null;
          const dmin = d2 != null ? Math.min(d1, d2) : d1, dmax = d2 != null ? Math.max(d1, d2) : d1;
          const dtxt = rng(dmin, dmax !== dmin ? dmax : null);
          return { dmin, dmax, txt: `a cada ${rng(f.h, f.h2)} h → ${dtxt} ${dmin === 1 && dmax === 1 ? "dose" : "doses"}/dia` };
        }
        /* ---------- concentration & volume ---------- */
        let SEL = null; // selected concentration {v, v2?, unit, ...}
        const FAM = { g: ["m", 1000], mg: ["m", 1], mcg: ["m", 0.001], ng: ["m", 1e-6], units: ["u", 1], unit: ["u", 1], "international units": ["u", 1], meq: ["e", 1], mmol: ["o", 1], ml: ["v", 1] };
        const fam = (u) => FAM[String(u || "").toLowerCase()];
        const cHi = (c) => (c.v2 != null ? Math.max(c.v, c.v2) : c.v);
        const cLo = (c) => (c.v2 != null ? Math.min(c.v, c.v2) : c.v);
        const concTxt = (c) => `${rng(cLo(c), c.v2 != null ? cHi(c) : null)} ${U(c.unit)}/mL` + (c.faixa ? ` (faixa ${String(c.faixa).replace(/\./g, ",")} ${U(c.unit)}/mL)` : "");
        function volLine(lo, hi, du, mode) {
          const label = mode === "h" ? "Vazão da bomba" : "Volume";
          if (!SEL) return { k: label, cls: "x-hint", t: "Escolha uma concentração em “Concentração para cálculo de volume”." };
          if (String(du).toLowerCase() === "ml") return { k: label, cls: "x-hint", t: "Dose já expressa em mL." };
          const fd = fam(du), fc = fam(SEL.unit);
          if (!fd || !fc || fd[0] !== fc[0]) return { k: label, cls: "x-bad", t: "Unidade da concentração não corresponde à dose — escolha outra" };
          const k = fd[1] / fc[1], per = mode === "h" ? "/h" : "";
          const vLo = (lo * k) / cHi(SEL), vHi = ((hi ?? lo) * k) / cLo(SEL);
          const conv = k !== 1 ? ` = ${rng(lo * k, hi != null ? hi * k : null)} ${U(SEL.unit)}${per}` : "";
          return { k: label, cls: "x-vol", s: `${rng(vLo, vHi)} ${mode === "h" ? "mL/h" : "mL"}`, t: `${rng(lo, hi)} ${U(du)}${per}${conv} ÷ ${concTxt(SEL)} = ${rng(vLo, vHi)} ${mode === "h" ? "mL/h" : "mL por dose"}` };
        }

        function calc(d, f, w) {
          const u = U(d.unit), per = d.per || "dose";
          const lo = d.lo, hi = d.hi != null && d.hi !== d.lo ? d.hi : null;
          const base = `${rng(lo, hi)} ${u}/kg/${PER[per] || per}`;
          const every = f && f.h && (per === "dose" || per === "day") ? `a cada ${rng(f.h, f.h2)} h` : "";
          if (w == null) return { main: base, amt: base, every, extra: [], vol: [], hint: "Informe o peso para calcular." };
          const a = lo * w, b = hi != null ? hi * w : null, W = `× ${fmt(w)} kg`;
          const fi = freqInfo(f), r = { extra: [], vol: [], every, amt: `${rng(a, b)} ${u}/${PER[per] || per}` };
          if (per === "dose") {
            r.amt = `${rng(a, b)} ${u}`;
            r.main = `${base} ${W} = ${rng(a, b)} ${u} por dose`;
            if (fi) { const mn = a * fi.dmin, mx = (b ?? a) * fi.dmax; r.extra.push(`${fi.txt} → ${rng(mn, mx)} ${u}/dia`); }
            r.vol.push(volLine(a, b, d.unit, "dose"));
          } else if (per === "day") {
            r.main = `${base} ${W} = ${rng(a, b)} ${u}/dia`;
            if (fi) {
              const mn = a / fi.dmax, mx = (b ?? a) / fi.dmin;
              r.extra.push(`${fi.txt} → ${rng(mn, mx)} ${u} por dose`);
              r.amt = `${rng(mn, mx !== mn ? mx : null)} ${u}`;
              r.every = `${every} (${rng(a, b)} ${u}/dia)`;
              r.vol.push(volLine(mn, mx !== mn ? mx : null, d.unit, "dose"));
            }
          } else if (per === "hour") {
            r.main = `${base} ${W} = ${rng(a, b)} ${u}/h`;
            r.vol.push(volLine(a, b, d.unit, "h"));
          } else if (per === "minute") {
            r.main = `${base} ${W} = ${rng(a, b)} ${u}/min`;
            r.extra.push(`× 60 min = ${rng(a * 60, b != null ? b * 60 : null)} ${u}/h`);
            r.vol.push(volLine(a * 60, b != null ? b * 60 : null, d.unit, "h"));
          } else {
            r.main = `${base} ${W} = ${rng(a, b)} ${u} por ${PER[per] || per}`;
          }
          return r;
        }

        /* ---------- dose máxima absoluta (maxabs) ----------
         * Auditoria dos dados (27/12/2026): 43 itens maxabs, todos no padrão
         * "maximum/MAX [dose|dosage] valor unidade [/dose|/day]"
         * (16 /day, 12 /dose, 4 com a palavra dose/dosage, 11 sem período).
         * Só estruturamos o inequívoco: sem período explícito (nem a palavra
         * dose/dosage) é ambíguo e continua sendo só texto, sem comparação.
         * O parse é no cliente porque regenerar os dados exige o PDF do
         * NeoFax (scripts/parse.py); os arquivos de dados não são editados.
         * A comparação ALERTA quando excede — nunca limita a dose. */
        const MAXABS_RE = /^\s*(?:maximum|max)\b\s*(dosage|dose)?\s*:?\s*(\d+(?:\.\d+)?)\s*(international units|units?|iu|mcg|mg|g|ng|ml|meq|mmol)\s*(?:\/\s*(dose|day))?\s*$/i;
        function parseMaxAbs(txt) {
          const m = String(txt || "").match(MAXABS_RE);
          if (!m) return null;
          const per = m[4] ? m[4].toLowerCase() : m[1] ? "dose" : null;
          if (!per) return null;
          let unit = m[3].toLowerCase();
          if (unit === "ml") unit = "mL";
          else if (unit === "meq") unit = "mEq";
          else if (unit === "iu" || unit === "international units" || unit === "unit") unit = "units";
          return { v: Number(m[2]), unit, per, txt };
        }
        /* Compara o teto da faixa calculada (hi × peso) com cada máximo
         * estruturável do item, convertendo período via frequência quando
         * preciso (dose↔dia). Retorna [{mx, calc, over}] só do comparável. */
        function maxAbsCheck(item, d, w) {
          if (w == null || d.kind === "max") return [];
          const per = d.per || "dose";
          if (per !== "dose" && per !== "day") return [];
          const fi = freqInfo(item.freq);
          const hiAmt = (d.hi != null ? d.hi : d.lo) * w;
          const doseHi = per === "dose" ? hiAmt : fi ? hiAmt / fi.dmin : null;
          const dayHi = per === "day" ? hiAmt : fi ? hiAmt * fi.dmax : null;
          return (item.maxabs || []).map((m) => {
            const mx = parseMaxAbs(m.txt);
            if (!mx) return null;
            const amt = mx.per === "dose" ? doseHi : dayHi;
            if (amt == null) return null;
            const fd = fam(d.unit), fm = fam(mx.unit);
            if (!fd || !fm || fd[0] !== fm[0]) return null;
            const calcAmt = (amt * fd[1]) / fm[1];
            return { mx, calc: calcAmt, over: calcAmt > mx.v + 1e-9 };
          }).filter(Boolean);
        }

        /* ---------- pieces ---------- */
        function refEl(drug, page, refs, short) {
          const d = el("details", "x-ref");
          const has = refs && refs.length;
          d.append(el("summary", null, (short ? `p. ${page}` : `NeoFax 2026 · ${drug.name} · p. ${page}`) + (has ? ` · Ref. ${refs.join(", ")}` : "")));
          if (has) {
            const ol = el("ol");
            refs.forEach((r) => {
              const li = el("li", null, (drug.refs && drug.refs[String(r)]) || "Citação não encontrada na monografia.");
              li.value = r;
              ol.append(li);
            });
            d.append(ol);
          } else d.append(el("p", null, "Sem referência numerada neste item; confira a página citada."));
          return d;
        }
        const ROUTE_RE = /\b(IV\/IM|IV or IM|IM or IV|IV|IM|orally|oral|PO|SUBQ|subcutaneous(?:ly)?|intranasal(?:ly)?|rectally|rectal|inhaled|nebulized|topically|topical|intratracheal(?:ly)?|endotracheal(?:ly)?|intravitreal)\b/i;
        function routeOf(text, txt) {
          const i = txt ? text.indexOf(txt) : -1;
          const m = (i >= 0 && text.slice(i + txt.length).split(/\.\s/)[0].slice(0, 60).match(ROUTE_RE)) || text.match(ROUTE_RE);
          if (!m) return "";
          const r = m[1].toLowerCase();
          if (/\//.test(r) || / or /.test(r)) return "IV/IM";
          if (r === "iv" || r === "im") return r.toUpperCase();
          if (/^(orally|oral|po)$/.test(r)) return "VO";
          if (/^(subq|subcut)/.test(r)) return "SC";
          if (/^intranasal/.test(r)) return "intranasal";
          if (/^rect/.test(r)) return "retal";
          if (/^(inhaled|nebulized)$/.test(r)) return "inalatória";
          if (/^topical/.test(r)) return "tópica";
          if (/tracheal/.test(r)) return "intratraqueal";
          return "intravítrea";
        }
        function critLine(conds, res, page, refs) {
          const bits = conds.map((c, k) => (res[k] === true ? "✓ " : res[k] === false ? "✗ " : "? ") + interp(c));
          bits.push("p. " + page);
          if (refs && refs.length) bits.push("ref " + refs.join(", "));
          return el("p", "x-crit", bits.join(" · "));
        }
        function more(pairs) {
          const box = el("div", "x-more");
          pairs.forEach(([l, n]) => {
            if (!n) return;
            const d = el("details", "x-ref");
            d.append(el("summary", null, l), n);
            box.append(d);
          });
          return box;
        }
        function origText(drug, text, refs, pre) {
          const w = el("div", "x-orig");
          const t = el(pre ? "pre" : "p", pre ? "x-pre" : "x-text", text);
          t.lang = "en";
          w.append(t);
          if (refs && refs.length) {
            const ol = el("ol");
            refs.forEach((r) => {
              const li = el("li", null, (drug.refs && drug.refs[String(r)]) || "Citação não encontrada na monografia.");
              li.value = r;
              ol.append(li);
            });
            w.append(ol);
          }
          return w;
        }
        function doseBlock(drug, item, conds, p) {
          const res = conds.map((c) => evalCond(c, p));
          const st = !conds.length ? "none" : res.includes(false) ? "no" : res.includes(null) ? "missing" : "yes";
          const b = el("div", "x-dose"), cb = el("div", "x-calc"), lines = new Set(), alertLines = new Set();
          (item.doses || []).forEach((d) => {
            const r = calc(d, item.freq, p.WT), ld = d.kind === "load", mx = d.kind === "max";
            const parts = [(ld ? "Ataque: " : mx ? "Máx.: " : "") + r.amt + (r.vol[0] && r.vol[0].s ? " = " + r.vol[0].s : "")];
            const rt = routeOf(item.text, d.txt);
            if (rt && !mx) parts.push(rt);
            if (!ld && !mx && r.every) parts.push(r.every);
            const line = parts.join(" · ");
            const dup = lines.has(line);
            if (!dup) {
              lines.add(line);
              b.append(el("p", "x-res", line));
            }
            /* Alerta de dose máxima absoluta no cartão (não só no expansível). */
            maxAbsCheck(item, d, p.WT).filter((c) => c.over).forEach((c) => {
              const perLabel = c.mx.per === "day" ? "dia" : "dose";
              const msg = `⚠ Acima da dose máxima absoluta citada: calculado até ${fmt(c.calc)} ${U(c.mx.unit)}/${perLabel} × máximo ${fmt(c.mx.v)} ${U(c.mx.unit)}/${perLabel} (“${c.mx.txt}”, p. ${item.page}). Confira o texto original — a dose NÃO foi limitada automaticamente.`;
              if (!alertLines.has(msg)) { alertLines.add(msg); b.append(el("p", "x-bad x-max", msg)); }
            });
            if (dup) return;
            const g = el("div");
            g.append(el("p", "x-k", KIND[d.kind] || "Dose"), el("p", "x-big", r.main));
            r.extra.forEach((x) => g.append(el("p", null, x)));
            r.vol.forEach((v) => g.append(el("p", "x-k", v.k), el("p", v.cls, v.t)));
            if (r.hint) g.append(el("p", "x-hint", p.wtHeld && !p.wtHeld.confirmed
              ? "Cálculo retido: confirme o peso incomum no painel acima para calcular."
              : r.hint));
            cb.append(g);
          });
          if (item.freq && item.freq.txt) cb.append(el("p", "x-hint", "Intervalo lido do texto: “" + item.freq.txt + "”"));
          const allChecks = (item.doses || []).flatMap((d) => maxAbsCheck(item, d, p.WT));
          (item.maxabs || []).forEach((m) => {
            const c = allChecks.find((x) => x.mx.txt === m.txt);
            if (!c) { cb.append(el("p", "x-hint", "Máximo absoluto: " + m.txt)); return; }
            const perLabel = c.mx.per === "day" ? "dia" : "dose";
            cb.append(el("p", c.over ? "x-bad" : "x-hint",
              `Máximo absoluto: ${m.txt} — calculado até ${fmt(c.calc)} ${U(c.mx.unit)}/${perLabel}, ${c.over ? "acima" : "abaixo"} do máximo de ${fmt(c.mx.v)} ${U(c.mx.unit)}/${perLabel}.`));
          });
          const crit = critLine(conds, res, item.page, item.refs);
          if (st === "none") crit.prepend(el("span", "x-tag", "confira o texto"));
          if (st === "missing") {
            const need = [...new Set(conds.filter((c, k) => res[k] === null).map((c) => (VARS[c.var] || [c.var])[0]))];
            crit.prepend(el("span", "x-tag", "faltam dados: " + need.join(", ")));
          }
          b.append(crit, more([["Cálculo", (item.doses || []).length ? cb : null], ["Texto original", origText(drug, item.text, item.refs)]]));
          return { node: b, st };
        }

        function inR(r, v) {
          if (v == null || !r) return false;
          const [mn, mi, mx, xi] = r;
          if (mn != null && (mi ? v < mn : v <= mn)) return false;
          if (mx != null && (xi ? v > mx : v >= mx)) return false;
          return true;
        }
        function rTxt(r, u) {
          if (!r) return "—";
          const [mn, mi, mx, xi] = r;
          if (mn == null && mx == null) return "qualquer";
          if (mn != null && mx != null) return `${mi ? "" : ">"}${fmt(mn)}–${xi ? "" : "<"}${fmt(mx)} ${u}`;
          if (mn != null) return `${mi ? "≥" : ">"}${fmt(mn)} ${u}`;
          return `${xi ? "≤" : "<"}${fmt(mx)} ${u}`;
        }
        function cellDose(cell, head, w) {
          if (!/dose/i.test(head)) return null;
          const m = String(cell).match(/^\s*(\d+(?:[.,]\d+)?)\s*(?:(mg|mcg|g)\s*\/\s*kg[^\s†‡¶*]*)?/i);
          if (!m) return null;
          const pure = /^\s*\d+(?:[.,]\d+)?\s*$/.test(cell);
          if (!pure && !m[2]) return null;
          const v = Number(m[1].replace(",", ".")), u = (m[2] || "mg").toLowerCase();
          return { v, u, txt: w == null ? null : `${fmt(v)} ${u}/kg × ${fmt(w)} kg = ${fmt(v * w)} ${u}` };
        }
        const isInt = (h) => /interval/i.test(h);
        const RAW_RE = /(?<![\d.,])(\d+(?:\.\d+)?)(?:\s*(?:to|-|–)\s*(\d+(?:\.\d+)?))?\s*(mg|mcg|units?|mEq|mmol|mL)\s*\/\s*kg(?:\s*\/\s*(dose|day|hour|min(?:ute)?)\b)?/gi;
        const RAW_PER = { day: "/dia", hour: "/h", min: "/min", minute: "/min" };
        function rawTable(raw, w) {
          const pre = el("pre", "x-pre");
          pre.lang = "en";
          let last = 0, m;
          RAW_RE.lastIndex = 0;
          while (w && (m = RAW_RE.exec(raw))) {
            const end = m.index + m[0].length, lo = Number(m[1]) * w, hi = m[2] != null ? Number(m[2]) * w : null;
            const u = m[3], per = RAW_PER[String(m[4] || "").toLowerCase()] || "";
            let s = `(= ${rng(lo, hi)} ${U(u.toLowerCase() === "ml" ? "mL" : u)}${per}`;
            const fd = fam(u), fc = SEL && fam(SEL.unit);
            if (fd && fc && fd[0] === fc[0]) {
              const k = fd[1] / fc[1];
              s += ` = ${rng((lo * k) / cHi(SEL), hi != null ? (hi * k) / cLo(SEL) : null)} mL${per}`;
            }
            pre.append(raw.slice(last, end), " ", el("mark", "x-rawmark", s + ")"));
            last = end;
          }
          pre.append(raw.slice(last));
          return pre;
        }
        function tableBlock(drug, item, p) {
          const t = item.table;
          const card = el("div", "x-dose");
          if (!t.ok) {
            card.append(el("p", "x-k", "Tabela do NeoFax — localize a linha do paciente"));
            card.append(rawTable(t.raw || "", p.WT));
            card.append(critLine([], [], item.page || t.page || (t.rows && t.rows[0] && t.rows[0].page) || "?", item.refs));
            return card;
          }
          t.rows = t.rows || [];
          const n = t.rows.length && t.rows[0].rest ? t.rows[0].rest.length : 0;
          const heads = ["IPM", "IPN"].concat(t.cols.slice(-n));
          const pmaW = p.PMA == null ? null : Math.floor(p.PMA + 1e-9);
          const hit = t.rows.findIndex((r) => inR(r.pma, pmaW) && inR(r.pna, p.PNA));
          const wrap = el("div", "table-wrap"), table = el("table"), thead = el("thead"), hr = el("tr");
          heads.forEach((h) => { const th = el("th", null, h); th.scope = "col"; th.lang = "en"; hr.append(th); });
          thead.append(hr);
          const tb = el("tbody");
          t.rows.forEach((r, k) => {
            const tr = el("tr", k === hit ? "is-highlight" : null);
            const th = el("th", "rowhead", rTxt(r.pma, "sem"));
            th.scope = "row";
            tr.append(th);
            const pn = el("td", null, rTxt(r.pna, "d"));
            pn.setAttribute("data-label", "IPN");
            tr.append(pn);
            r.rest.forEach((c, j) => {
              const h = heads[j + 2] || "";
              const pure = /^\s*\d+(?:[.,]\d+)?\s*$/.test(c);
              const td = el("td", null, isInt(h) && pure ? c.trim() + " h" : c);
              td.setAttribute("data-label", h);
              if (k === hit) {
                const cd = cellDose(c, h, p.WT);
                if (cd && cd.txt) {
                  const vl = volLine(cd.v * p.WT, null, cd.u, "dose");
                  td.append(el("span", "x-x", "× peso = " + fmt(cd.v * p.WT) + " " + cd.u + (vl.cls === "x-vol" ? " → " + fmt((cd.v * p.WT * fam(cd.u)[1]) / fam(SEL.unit)[1] / cHi(SEL)) + " mL" : "")));
                }
              }
              tr.append(td);
            });
            tb.append(tr);
          });
          table.append(thead, tb);
          wrap.append(table);

          const cb = el("div", "x-calc");
          const g = el("div");
          let line = "", crit;
          g.append(el("p", "x-k", "Tabela"));
          if (pmaW == null || p.PNA == null) { line = "Informe IG e IPN para localizar a linha da tabela."; g.append(el("p", "x-hint", line)); }
          else if (hit < 0) { line = `Nenhuma linha da tabela para IPM ${pmaW} sem e IPN ${fmt(p.PNA)} d`; g.append(el("p", null, line)); }
          else {
            const r = t.rows[hit], parts = [];
            g.append(el("p", null, `IPM ${pmaW} sem completas e IPN ${fmt(p.PNA)} d → linha ${rTxt(r.pma, "sem")} · ${rTxt(r.pna, "d")}`));
            let anyDose = false;
            r.rest.forEach((c, j) => {
              const h = heads[j + 2] || "";
              const cd = cellDose(c, h, p.WT);
              if (cd) {
                anyDose = true;
                g.append(el("p", "x-big", cd.txt || `${fmt(cd.v)} ${cd.u}/kg — informe o peso para calcular.`));
                if (cd.txt) {
                  const vl = volLine(cd.v * p.WT, null, cd.u, "dose");
                  g.append(el("p", "x-k", vl.k), el("p", vl.cls, vl.t));
                  parts.push(`${fmt(cd.v * p.WT)} ${cd.u}` + (vl.s ? " = " + vl.s : ""));
                } else parts.push(`${fmt(cd.v)} ${cd.u}/kg`);
              }
              if (isInt(h)) {
                const m = String(c).match(/^\s*(\d+(?:[.,]\d+)?)/);
                if (m) { const hh = Number(m[1].replace(",", ".")); parts.push(`a cada ${fmt(hh)} h`); g.append(el("p", null, `Intervalo: a cada ${fmt(hh)} h → ${fmt(24 / hh)} ${24 / hh === 1 ? "dose" : "doses"}/dia`)); }
              }
            });
            if (!anyDose) { parts.push("dose por kg no texto"); g.append(el("p", "x-hint", "A tabela dá o intervalo; a dose por kg está no texto do item acima.")); }
            line = parts.join(" · ");
            crit = el("p", "x-crit", `✓ IPM ${rTxt(r.pma, "sem")} · ✓ IPN ${rTxt(r.pna, "d")} · p. ${r.page || item.page}` + (item.refs && item.refs.length ? " · ref " + item.refs.join(", ") : ""));
          }
          cb.append(g);
          card.append(el("p", hit < 0 ? "x-res x-res--muted" : "x-res", line));
          card.append(crit || critLine([], [], item.page, item.refs));
          card.append(more([["Ver tabela completa", wrap], ["Cálculo", cb], ["Texto original", origText(drug, t.raw, item.refs, true)]]));
          return card;
        }

        /* ---------- concentration section ---------- */
        const TAG = { padrao: "padrão ISMP/VON", max: "concentração máxima", comercial: "apresentação comercial", diluicao: "diluição citada", estabilidade: "citada em estabilidade", citada: "citada no texto" };
        const TAGP = { padrao: 0, max: 1, comercial: 2, diluicao: 3, estabilidade: 4, citada: 5 };
        function rShort(r) {
          r = String(r || "").trim();
          if (!r) return "";
          if (/^(intravenous|iv)\b/i.test(r)) return "IV";
          if (/^(intramuscular|im)\b/i.test(r)) return "IM";
          if (/^oral/i.test(r)) return "Oral";
          if (/^intravitreal/i.test(r)) return "Intravítrea";
          if (/^intranasal/i.test(r)) return "Intranasal";
          return r.replace(/:$/, "");
        }
        function wtCond(c) {
          if (c.var !== "WT") return interp(c);
          const g = (x) => (x < 1 ? fmt(x * 1000) + " g" : fmt(x) + " kg");
          if (c.min != null && c.max != null) return `${g(c.min)}–${g(c.max)}`;
          if (c.min != null) return (c.minInc ? "≥" : ">") + g(c.min);
          if (c.max != null) return (c.maxInc ? "≤" : "<") + g(c.max);
          return "";
        }
        let CS = null; // conc UI state for current drug
        function buildConc(drug) {
          const opts = [], seen = {};
          (drug.concs || []).forEach((c) => {
            const key = [c.v, c.v2 ?? "", String(c.unit).toLowerCase(), rShort(c.route)].join("|");
            if (seen[key] != null) {
              const o = opts[seen[key]];
              if ((TAGP[c.tag] ?? 9) < (TAGP[o.c.tag] ?? 9)) o.c = c;
              return;
            }
            seen[key] = opts.length;
            opts.push({ key: String(opts.length), c });
          });
          const sec = el("div", "x-conc");
          const line = el("p", "x-concline"), ltxt = el("span"), btn = el("button", "x-linkbtn", "trocar");
          btn.type = "button";
          btn.setAttribute("aria-expanded", "false");
          line.append(ltxt, " ", btn);
          const box = el("div", "x-concbox"), warn = el("div", "x-conc");
          box.hidden = true;
          btn.addEventListener("click", () => {
            box.hidden = !box.hidden;
            btn.textContent = box.hidden ? "trocar" : "fechar";
            btn.setAttribute("aria-expanded", String(!box.hidden));
          });
          sec.append(line, warn, box);
          const f = el("div", "x-field");
          const lb = el("label", null, "Concentração");
          lb.htmlFor = "conc";
          const sel = el("select", "x-input");
          sel.id = "conc";
          sel.append(new Option(opts.length ? "Nenhuma (escolha…)" : "Nenhuma concentração citada na monografia", ""));
          opts.forEach((o) => {
            const c = o.c, cd = (c.conds || []).map(wtCond).filter(Boolean).join(", ");
            const rt = rShort(c.route);
            o.label = `${concTxt(c)} · ${TAG[c.tag] || c.tag}${cd ? " (" + cd + ")" : ""}${rt ? " · " + rt : ""} · p. ${c.page}`;
            sel.append(new Option(o.label, o.key));
          });
          sel.append(new Option("Outra concentração…", "other"));
          f.append(lb, sel);
          const other = el("div", "x-split");
          other.hidden = true;
          const ov = el("input", "x-input");
          ov.inputMode = "decimal"; ov.placeholder = "ex.: 10"; ov.autocomplete = "off";
          ov.setAttribute("aria-label", "Concentração, valor");
          const ou = el("select", "x-input");
          ou.setAttribute("aria-label", "Concentração, unidade");
          ["mg", "mcg", "units", "mEq", "mmol", "g"].forEach((u) => ou.append(new Option(U(u) + "/mL", u)));
          other.append(ov, ou);
          f.append(other);
          const info = el("div", "x-sec");
          box.append(f, info);
          CS = { drug, opts, sel, other, ov, ou, info, ltxt, warn, mode: "auto" };
          sel.addEventListener("change", () => {
            CS.mode = sel.value === "other" ? "other" : "pick";
            if (CS.mode === "other") setTimeout(() => ov.focus(), 0);
            render();
          });
          ov.addEventListener("input", render);
          ou.addEventListener("change", render);
          return sec;
        }
        function updateConc(p) {
          const { drug, opts, sel, other, ov, ou, info, ltxt, warn } = CS;
          warn.innerHTML = "";
          let val = sel.value;
          if (CS.mode === "auto") {
            let i = opts.findIndex((o) => o.c.tag === "padrao" && (o.c.conds || []).length && o.c.conds.every((c) => evalCond(c, p) === true));
            if (i < 0) i = opts.findIndex((o) => o.c.tag === "padrao");
            val = i >= 0 ? opts[i].key : "";
            sel.value = val;
          }
          other.hidden = val !== "other";
          info.innerHTML = "";
          SEL = null;
          if (val === "other") {
            const v = num(ov.value);
            if (v && v > 0) SEL = { v, unit: ou.value, custom: true };
            else info.append(el("p", "x-hint x-note", "Informe o valor da concentração."));
          } else if (val !== "") {
            const o = opts.find((x) => x.key === val);
            if (o) {
              SEL = o.c;
              if (CS.mode === "auto") info.append(el("p", "x-note", "Selecionada automaticamente: concentração padrão" + ((o.c.conds || []).length ? " para o peso informado." : ".")));
              const s = el("p", "x-src");
              const q = el("span", null, "Fonte: ");
              const t = el("q", null, o.c.txt);
              t.lang = "en";
              s.append(q, t);
              info.append(s, refEl(drug, o.c.page, o.c.refs));
            }
          } else info.append(el("p", "x-note", "Sem concentração selecionada: os volumes não serão calculados."));
          if (SEL) {
            const fs = fam(SEL.unit), rs = rShort(SEL.route);
            const hits = [], done = {};
            (drug.concs || []).forEach((m) => {
              if (m.tag !== "max" || m === SEL) return;
              const fm = fam(m.unit);
              if (!fs || !fm || fs[0] !== fm[0]) return;
              const rm = rShort(m.route);
              if (!SEL.custom && rs && rm && rs !== rm) return;
              const mv = (cHi(m) * fm[1]) / fs[1];
              if (cHi(SEL) > mv + 1e-9) {
                const tx = `${concTxt(m)}, p. ${m.page}`;
                if (!done[tx]) { done[tx] = 1; hits.push(tx); }
              }
            });
            hits.forEach((h) => warn.append(el("p", "x-bad x-max", `Acima da concentração máxima citada (${h})`)));
            info.append(el("p", "x-note", "Os volumes abaixo usam esta concentração em todas as doses; confira se a via corresponde."));
          }
          const rt = SEL && rShort(SEL.route);
          ltxt.textContent = "Concentração: " + (!SEL ? (val === "other" ? "informe o valor" : "nenhuma — volumes não calculados")
            : SEL.custom ? concTxt(SEL) + " · informada" : `${concTxt(SEL)} · ${TAG[SEL.tag] || SEL.tag}${rt ? " · " + rt : ""} · p. ${SEL.page}`);
        }

        /* ---------- administration section ---------- */
        const CONC_RE = /\d+(?:[.,]\d+)?(?:\s*(?:to|-|–)\s*\d+(?:[.,]\d+)?)?\s*(?:mg|mcg|micrograms?|g|units?|international units|mEq|mmol)\s*(?:\/|per)\s*mL\b/gi;
        function highlight(text, infs) {
          const rs = [];
          const low = text.toLowerCase();
          (infs || []).forEach((ph) => {
            const i = low.indexOf(String(ph).toLowerCase());
            if (i >= 0) rs.push([i, i + ph.length, 1]);
          });
          let m;
          CONC_RE.lastIndex = 0;
          while ((m = CONC_RE.exec(text))) rs.push([m.index, m.index + m[0].length, 0]);
          rs.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
          const frag = document.createDocumentFragment();
          let pos = 0;
          rs.forEach(([a, b, inf]) => {
            if (a < pos) return;
            if (a > pos) frag.append(document.createTextNode(text.slice(pos, a)));
            frag.append(el("mark", "x-hl" + (inf ? " x-hl--inf" : ""), text.slice(a, b)));
            pos = b;
          });
          if (pos < text.length) frag.append(document.createTextNode(text.slice(pos)));
          return frag;
        }
        function buildAdmin(drug) {
          const items = drug.admin || [];
          if (!items.length) return null;
          const sec = el("div", "x-sec");
          const det = el("details", "x-coll");
          const sum = el("summary"), h3 = el("h3", null, "Administração e diluição");
          sum.append(h3);
          det.append(sum);
          const body = el("div", "x-admin");
          const infs = [], seen = {}, pt = [];
          items.forEach((a) => (a.inf || []).forEach((ph) => {
            const k = ph.toLowerCase();
            if (!seen[k]) { seen[k] = 1; infs.push(`${ph} (p. ${a.page})`); pt.push(ph); }
          }));
          if (pt.length) {
            const tr = (s) => s.replace(/^over\s+/i, "").replace(/a period of\s+/i, "").replace(/at least/gi, "pelo menos").replace(/\bto\b/g, "a").replace(/\bminutes?\b/i, "min").replace(/\bhours?\b/i, "h");
            h3.append(el("span", null, "Infundir em " + tr(pt[0]) + (pt.length > 1 ? ` (+${pt.length - 1})` : "")));
          }
          if (infs.length) {
            const row = el("div", "x-infrow");
            row.append(el("span", null, "Tempo de infusão:"));
            infs.forEach((t) => { const s = el("span", "pill", t); s.lang = "en"; row.append(s); });
            body.append(row);
          }
          items.forEach((a) => {
            if (a.type === "route") { const h = el("h4", "x-route", a.text); h.lang = "en"; body.append(h); }
            else if (a.type === "heading") { const h = el("p", "x-ah", a.text); h.lang = "en"; body.append(h); }
            else {
              const box = el("div", "x-ap");
              if (a.sect === "Available") box.append(el("p", "x-avail", "Apresentação comercial"));
              const t = el("p", "x-text");
              t.lang = "en";
              t.append(highlight(a.text, a.inf));
              box.append(t, refEl(drug, a.page, a.refs, true));
              body.append(box);
            }
          });
          det.append(body);
          sec.append(det);
          return sec;
        }

        /* ---------- render ---------- */
        let built = null, dosesBox = null, notesBox = null, notesDet = null, notesCount = null, naOpen = false;
        function build(drug) {
          out.innerHTML = "";
          naOpen = false;
          const head = el("div", "x-drug");
          head.append(el("h2", null, drug.name));
          const meta = el("p", "x-meta");
          if (drug.boxed) meta.append(el("span", "x-boxed", "Boxed Warning"));
          meta.append(el("span", null, `NeoFax 2026 · p. ${drug.pages[0]}–${drug.pages[1]}`));
          head.append(meta, buildConc(drug));
          out.append(head);
          const ds = el("div", "x-sec");
          ds.append(el("h3", null, "Doses para este paciente"));
          dosesBox = el("div", "x-cards");
          ds.append(dosesBox);
          out.append(ds);
          const adm = buildAdmin(drug);
          if (adm) out.append(adm);
          notesDet = el("details", "x-coll");
          const sum = el("summary"), h3 = el("h3", null, "Observações e ajustes");
          notesCount = el("span");
          h3.append(notesCount);
          sum.append(h3);
          notesBox = el("div", "x-admin");
          notesDet.append(sum, notesBox);
          out.append(notesDet);
          built = drug;
        }
        function render() {
          const p = patient();
          showPma(p);
          updBar(p);
          renderAlerts(p);
          if (!current) return;
          const drug = current;
          if (built !== drug) build(drug);
          updateConc(p);
          dosesBox.innerHTML = "";
          notesBox.innerHTML = "";
          const seen = new Set(), na = [], notes = [];
          let inherited = [], pend = [], card = null, fresh = false, nCards = 0;
          const ctxOf = () => pend.join(" · ");
          const getCard = () => {
            if (!card) {
              card = el("article", "x-card");
              if (pend.length > 1) { const e = el("p", "x-eyebrow", pend.slice(0, -1).join(" · ")); e.lang = "en"; card.append(e); }
              if (pend.length) { const h = el("h4", null, pend[pend.length - 1]); h.lang = "en"; card.append(h); }
              dosesBox.append(card);
              nCards++;
            }
            return card;
          };
          drug.items.forEach((item) => {
            if (item.type === "heading") {
              if (!fresh) pend = [];
              pend.push(item.text);
              fresh = true;
              card = null;
              inherited = [];
              return;
            }
            if (item.type === "cond") { inherited = item.conds || []; return; }
            if (item.type === "dose" || item.type === "note") {
              const key = item.type + "|" + item.text;
              if (seen.has(key)) return;
              seen.add(key);
            }
            fresh = false;
            if (item.type === "dose") {
              const { node, st } = doseBlock(drug, item, inherited.concat(item.conds || []), p);
              if (st === "no") na.push([ctxOf(), node]);
              else getCard().append(node);
            } else if (item.type === "note") notes.push([ctxOf(), item]);
            else if (item.type === "table") getCard().append(tableBlock(drug, item, p));
          });
          if (!nCards) dosesBox.append(el("p", "x-placeholder", drug.items.some((i) => i.type === "dose") ? "Nenhuma dose estruturada se aplica a este paciente." : "Sem dose por kg estruturada — leia o texto da monografia."));
          const group = (box, rows, fn) => {
            let last = null;
            rows.forEach(([ctx, x]) => {
              if (ctx && ctx !== last) { const e = el("p", "x-ah", ctx); e.lang = "en"; box.append(e); }
              last = ctx;
              box.append(fn(x));
            });
          };
          if (na.length) {
            const det = el("details", "x-na"), body = el("div", "x-admin");
            det.open = naOpen;
            det.addEventListener("toggle", () => (naOpen = det.open));
            det.append(el("summary", null, `${na.length} ${na.length > 1 ? "doses não se aplicam" : "dose não se aplica"} a este paciente — ver`), body);
            group(body, na, (n) => n);
            dosesBox.append(det);
          }
          notesDet.hidden = !notes.length;
          notesCount.textContent = String(notes.length);
          group(notesBox, notes, (item) => {
            const box = el("div", "x-ap"), t = el("p", "x-text", item.text);
            t.lang = "en";
            const cs = item.conds || [];
            box.append(t, critLine(cs, cs.map((c) => evalCond(c, p)), item.page, item.refs));
            return box;
          });
        }

        [wtIn, pnaIn, gawIn, gadIn].forEach((i) => i.addEventListener("input", render));
        render();
      })();
    