# Dosagem Neonatal · NeoFax 2026

Calculadora de doses neonatais baseada no *NeoFax Micromedex 2026 – Collection of Neonatal Drug Monographs* (335 monografias).

Informe o medicamento, o peso, a idade gestacional ao nascer e a idade pós-natal. O app mostra as doses que se aplicam ao paciente, a memória de cálculo (mg e mL, vazão em mL/h), a página do NeoFax e a referência citada, além de administração e diluição.

## Estrutura
- `index.html` – tela do app (abra pelo GitHub Pages ou direto no navegador).
- `app.js` / `app.css` – lógica e estilo.
- `data/neofax_data.js` – dados estruturados carregados pelo app; `data/neofax_dose.json` – os mesmos dados em JSON.
- `hark.css`, `hark-hero.css`, `hark.js` – estilo base.
- `scripts/extract.py` e `scripts/parse.py` – extração e interpretação do PDF.

## Rodar no GitHub Pages
Settings → Pages → Build and deployment: *Deploy from a branch*, branch `main`, pasta `/ (root)`. Em repositório privado, o Pages exige plano pago do GitHub.

## Gerar os dados de novo
```
pdftotext -layout NeoFax.pdf neofax.txt
python3 scripts/extract.py && python3 scripts/parse.py
# depois: echo "window.NEOFAX_DATA=$(cat neofax_dose.json);" > data/neofax_data.js
```

## Aviso
Ferramenta de apoio. A interpretação automática pode errar: confira sempre o texto original, a página citada e o protocolo da sua instituição antes de prescrever. O conteúdo do NeoFax é protegido por direitos autorais; mantenha o repositório privado.
