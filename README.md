# Dosagem Neonatal · NeoFax 2026

Calculadora de doses neonatais baseada no *NeoFax Micromedex 2026 – Collection of Neonatal Drug Monographs* (335 monografias).

Informe o medicamento, o peso, a idade gestacional ao nascer e a idade pós-natal. O app mostra as doses que se aplicam ao paciente, a memória de cálculo (mg e mL, vazão em mL/h), a página do NeoFax e a referência citada, além de administração e diluição.

## Estrutura
- `app/index.html` – app completo (abre direto no navegador; os dados já estão embutidos).
- `app/neofax_dose.json` – dados estruturados extraídos do NeoFax.
- `scripts/extract.py` – separa as monografias e as seções Dose, Administration e References a partir do `pdftotext -layout`.
- `scripts/parse.py` – interpreta doses, frequências, critérios (IG, IPM, IPN, peso), tabelas e concentrações e gera o JSON.

## Gerar os dados de novo
```
pdftotext -layout NeoFax.pdf neofax.txt
python3 scripts/extract.py && python3 scripts/parse.py
```

## Aviso
Ferramenta de apoio. A interpretação automática pode errar: confira sempre o texto original, a página citada e o protocolo da sua instituição antes de prescrever. O conteúdo do NeoFax é protegido por direitos autorais; mantenha o repositório privado.
