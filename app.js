const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

const controls = {
  scenario: document.getElementById('scenario'),
  collections: document.getElementById('collections'),
  supplierTerm: document.getElementById('supplierTerm'),
  marketing: document.getElementById('marketing'),
  inventory: document.getElementById('inventory'),
  fixedCosts: document.getElementById('fixedCosts')
};

const labels = {
  collections: document.getElementById('collectionsValue'),
  supplierTerm: document.getElementById('supplierTermValue'),
  marketing: document.getElementById('marketingValue'),
  inventory: document.getElementById('inventoryValue'),
  fixedCosts: document.getElementById('fixedCostsValue')
};

const kpis = {
  utility: document.getElementById('utilityKpi'),
  cash: document.getElementById('cashKpi'),
  deficit: document.getElementById('deficitKpi'),
  finance: document.getElementById('financeKpi'),
  insight: document.getElementById('insightBox')
};

const tableBody = document.getElementById('cashTableBody');
const pdfBtn = document.getElementById('pdfBtn');
const firstNameInput = document.getElementById('firstName');
const lastNameInput = document.getElementById('lastName');
const formHint = document.getElementById('formHint');

const charts = {};
let latestRows = [];
let latestSummary = {};

function formatCurrency(value) {
  return new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(value);
}

function scenarioModifiers(mode) {
  if (mode === 'optimista') return { sales: 1.14, delinquency: 0.91 };
  if (mode === 'pesimista') return { sales: 0.86, delinquency: 1.17 };
  return { sales: 1, delinquency: 1 };
}

function computeModel() {
  const collectionsRatio = Number(controls.collections.value) / 100;
  const supplierDelayFactor = Number(controls.supplierTerm.value) >= 45 ? 0.65 : 0.35;
  const marketing = Number(controls.marketing.value);
  const inventory = Number(controls.inventory.value);
  const fixedCosts = Number(controls.fixedCosts.value);
  const mode = scenarioModifiers(controls.scenario.value);

  let startingBalance = 11000;
  const rows = [];

  for (let i = 0; i < months.length; i += 1) {
    const seasonalSales = 17000 + Math.sin(i / 2) * 2200 + i * 500;
    const accruedSales = seasonalSales * mode.sales;
    const delinquencyPressure = 1 - (1 - collectionsRatio) * mode.delinquency;

    const collections = accruedSales * delinquencyPressure + (i > 0 ? rows[i - 1].accruedSales * 0.2 : 0);
    const cogs = accruedSales * 0.53;
    const supplierCashOut = cogs * (1 - supplierDelayFactor) + (i > 0 ? rows[i - 1].cogs * supplierDelayFactor : 0);

    const cashIn = collections;
    const cashOut = supplierCashOut + marketing + fixedCosts + inventory * 0.18;
    const accountingUtility = accruedSales - cogs - marketing - fixedCosts - inventory * 0.1;

    const endingBalance = startingBalance + cashIn - cashOut;
    const financingNeed = endingBalance < 0 ? Math.abs(endingBalance) : 0;

    rows.push({
      month: months[i],
      opening: startingBalance,
      cashIn,
      cashOut,
      accountingUtility,
      ending: endingBalance,
      financingNeed,
      accruedSales,
      cogs
    });

    startingBalance = endingBalance;
  }

  return rows;
}

function updateDashboard(rows) {
  latestRows = rows;
  const totalUtility = rows.reduce((acc, row) => acc + row.accountingUtility, 0);
  const finalCash = rows.at(-1).ending;
  const deficitMonths = rows.filter((row) => row.ending < 0).length;
  const maxFinancingNeed = Math.max(...rows.map((row) => row.financingNeed));

  latestSummary = { totalUtility, finalCash, deficitMonths, maxFinancingNeed };

  kpis.utility.textContent = formatCurrency(totalUtility);
  kpis.cash.textContent = formatCurrency(finalCash);
  kpis.deficit.textContent = String(deficitMonths);
  kpis.finance.textContent = formatCurrency(maxFinancingNeed);

  const message =
    totalUtility > 0 && finalCash < 0
      ? 'Hay utilidad contable positiva, pero falta caja. Ajusta políticas de cobro y pagos para evitar financiamiento costoso.'
      : deficitMonths > 0
        ? 'Existen meses con déficit: prioriza acelerar cobros o postergar salidas para estabilizar la liquidez.'
        : 'La caja proyectada se mantiene saludable en el escenario actual. Evalúa reinversión sin comprometer liquidez.';
  kpis.insight.textContent = message;

  tableBody.innerHTML = rows
    .map((row) => {
      const status = row.ending >= 0 ? 'Superávit' : 'Déficit';
      const statusClass = row.ending >= 0 ? 'status-ok' : 'status-bad';
      return `
        <tr>
          <td>${row.month}</td>
          <td>${formatCurrency(row.opening)}</td>
          <td>${formatCurrency(row.cashIn)}</td>
          <td>${formatCurrency(row.cashOut)}</td>
          <td>${formatCurrency(row.accountingUtility)}</td>
          <td>${formatCurrency(row.ending)}</td>
          <td class="${statusClass}">${status}</td>
        </tr>
      `;
    })
    .join('');

  refreshCharts(rows);
}

function createCharts() {
  charts.utilityVsCash = new Chart(document.getElementById('utilityVsCashChart'), {
    type: 'line',
    data: {
      labels: months,
      datasets: [
        { label: 'Utilidad', data: [], borderColor: '#4f9cff', backgroundColor: '#4f9cff22', tension: 0.25 },
        { label: 'Liquidez (Saldo final)', data: [], borderColor: '#2bd9a0', backgroundColor: '#2bd9a022', tension: 0.25 }
      ]
    },
    options: { responsive: true, plugins: { legend: { labels: { color: '#d6ddf5' } } }, scales: chartScales() }
  });

  charts.inOut = new Chart(document.getElementById('inOutChart'), {
    type: 'bar',
    data: {
      labels: months,
      datasets: [
        { label: 'Entradas', data: [], backgroundColor: '#53adff' },
        { label: 'Salidas', data: [], backgroundColor: '#ff6b7daa' }
      ]
    },
    options: { responsive: true, plugins: { legend: { labels: { color: '#d6ddf5' } } }, scales: chartScales() }
  });

  charts.balance = new Chart(document.getElementById('balanceChart'), {
    type: 'line',
    data: {
      labels: months,
      datasets: [{ label: 'Saldo final', data: [], borderColor: '#ffcf55', backgroundColor: '#ffcf5528', fill: true, tension: 0.28 }]
    },
    options: { responsive: true, plugins: { legend: { labels: { color: '#d6ddf5' } } }, scales: chartScales() }
  });
}

function chartScales() {
  return {
    x: { ticks: { color: '#b5c2e8' }, grid: { color: 'rgba(255,255,255,0.06)' } },
    y: { ticks: { color: '#b5c2e8' }, grid: { color: 'rgba(255,255,255,0.06)' } }
  };
}

function refreshCharts(rows) {
  charts.utilityVsCash.data.datasets[0].data = rows.map((row) => Math.round(row.accountingUtility));
  charts.utilityVsCash.data.datasets[1].data = rows.map((row) => Math.round(row.ending));
  charts.utilityVsCash.update();

  charts.inOut.data.datasets[0].data = rows.map((row) => Math.round(row.cashIn));
  charts.inOut.data.datasets[1].data = rows.map((row) => Math.round(row.cashOut));
  charts.inOut.update();

  charts.balance.data.datasets[0].data = rows.map((row) => Math.round(row.ending));
  charts.balance.update();
}

function updateValueLabels() {
  labels.collections.textContent = `${controls.collections.value}%`;
  labels.supplierTerm.textContent = `${controls.supplierTerm.value} días`;
  labels.marketing.textContent = formatCurrency(Number(controls.marketing.value));
  labels.inventory.textContent = formatCurrency(Number(controls.inventory.value));
  labels.fixedCosts.textContent = formatCurrency(Number(controls.fixedCosts.value));
}

function recompute() {
  updateValueLabels();
  const rows = computeModel();
  updateDashboard(rows);
}

function buildPdf() {
  const fullName = `${firstNameInput.value.trim()} ${lastNameInput.value.trim()}`.trim();
  if (!firstNameInput.value.trim() || !lastNameInput.value.trim()) {
    formHint.textContent = 'Para generar el PDF, ingresa nombres y apellidos.';
    return;
  }

  formHint.textContent = '';
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF();

  doc.setFillColor(10, 31, 74);
  doc.rect(0, 0, 210, 40, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(18);
  doc.text('Reporte Ejecutivo - Presupuesto de Caja', 14, 18);
  doc.setFontSize(11);
  doc.text(`Participante: ${fullName}`, 14, 27);
  doc.text('Creado por Alexander Haro', 14, 34);

  doc.setTextColor(33, 46, 77);
  doc.setFontSize(12);
  doc.text('Resumen de resultados', 14, 52);
  doc.setFontSize(10);
  doc.text(`Utilidad anual: ${formatCurrency(latestSummary.totalUtility)}`, 14, 60);
  doc.text(`Liquidez final: ${formatCurrency(latestSummary.finalCash)}`, 14, 67);
  doc.text(`Meses con déficit: ${latestSummary.deficitMonths}`, 14, 74);
  doc.text(`Necesidad máxima de financiamiento: ${formatCurrency(latestSummary.maxFinancingNeed)}`, 14, 81);

  const deficits = latestRows.filter((row) => row.ending < 0).map((row) => row.month);
  doc.setFontSize(11);
  doc.text('Análisis de liquidez', 14, 94);
  doc.setFontSize(10);
  doc.text(
    deficits.length
      ? `Meses con déficit detectados: ${deficits.join(', ')}.`
      : 'No se detectaron meses con déficit en el escenario evaluado.',
    14,
    101
  );

  doc.text('Recomendaciones:', 14, 113);
  const tips = [
    '1) Fortalecer políticas de cobranza para adelantar entradas.',
    '2) Negociar plazos de pago con proveedores clave.',
    '3) Vincular inversión en marketing a metas de caja mensuales.',
    '4) Monitorear utilidad y liquidez como indicadores complementarios.'
  ];
  tips.forEach((line, i) => doc.text(line, 18, 120 + i * 7));

  doc.setDrawColor(45, 90, 161);
  doc.roundedRect(12, 157, 186, 34, 3, 3);
  doc.setFontSize(10);
  doc.text('Nota: Este reporte resume un flujo de efectivo proyectado y su necesidad', 16, 168);
  doc.text('de financiamiento según decisiones de operación y política de cobro/pago.', 16, 175);

  doc.save(`reporte_liquidez_${fullName.replace(/\s+/g, '_').toLowerCase()}.pdf`);
}

Object.values(controls).forEach((input) => input.addEventListener('input', recompute));
pdfBtn.addEventListener('click', buildPdf);

createCharts();
recompute();
