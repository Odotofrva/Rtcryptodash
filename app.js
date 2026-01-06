let provider = null;
let signer = null;
let activeProviderType = null; // "metamask" | "coinbase"
let cbWalletProvider = null;

let coinChart = null;
let selectedCoin = null; // { geckoId, name, symbol }

const UI = {
  connStatus: document.getElementById("connStatus"),
  walletAddress: document.getElementById("walletAddress"),
  walletNetwork: document.getElementById("walletNetwork"),
  walletBalance: document.getElementById("walletBalance"),

  providerName: document.getElementById("providerName"),
  chainId: document.getElementById("chainId"),
  lastUpdated: document.getElementById("lastUpdated"),

  accountsList: document.getElementById("accountsList"),

  btnConnectMM: document.getElementById("btnConnectMM"),
  btnConnectCB: document.getElementById("btnConnectCB"),
  btnDisconnect: document.getElementById("btnDisconnect"),
  btnRefresh: document.getElementById("btnRefresh"),

  btnSend: document.getElementById("btnSend"),
  sendTo: document.getElementById("sendTo"),
  sendAmt: document.getElementById("sendAmt"),
  sendHint: document.getElementById("sendHint"),

  buyQuery: document.getElementById("buyQuery"),
  btnBuyCoinbase: document.getElementById("btnBuyCoinbase"),
  btnBuyGecko: document.getElementById("btnBuyGecko"),

  trendingRows: document.getElementById("trendingRows"),
  tickerTrack: document.getElementById("tickerTrack"),

  clockGrid: document.getElementById("clockGrid"),

  // modal
  chartModal: document.getElementById("chartModal"),
  btnCloseChart: document.getElementById("btnCloseChart"),
  chartCoinName: document.getElementById("chartCoinName"),
  chartCoinSymbol: document.getElementById("chartCoinSymbol"),
  chartStatus: document.getElementById("chartStatus"),
  chartGeckoLink: document.getElementById("chartGeckoLink"),
  chartBuyLink: document.getElementById("chartBuyLink"),
  timeframes: document.getElementById("timeframes"),
  coinChartCanvas: document.getElementById("coinChart"),

  toast: document.getElementById("toast"),
};

const TICKER_COINS = [
  { id: "bitcoin", sym: "BTC" },
  { id: "ethereum", sym: "ETH" },
  { id: "solana", sym: "SOL" },
  { id: "binancecoin", sym: "BNB" },
  { id: "ripple", sym: "XRP" },
  { id: "cardano", sym: "ADA" },
  { id: "dogecoin", sym: "DOGE" },
  { id: "chainlink", sym: "LINK" },
];

const TIMEZONES = [
  { city: "New York", tz: "America/New_York" },
  { city: "Los Angeles", tz: "America/Los_Angeles" },
  { city: "London", tz: "Europe/London" },
  { city: "Paris", tz: "Europe/Paris" },
  { city: "Dubai", tz: "Asia/Dubai" },
  { city: "Tokyo", tz: "Asia/Tokyo" },
  { city: "Sydney", tz: "Australia/Sydney" },
  { city: "São Paulo", tz: "America/Sao_Paulo" },
  { city: "Johannesburg", tz: "Africa/Johannesburg" },
];

function toast(msg) {
  UI.toast.textContent = msg;
  UI.toast.classList.add("show");
  window.clearTimeout(toast._t);
  toast._t = window.setTimeout(() => UI.toast.classList.remove("show"), 2200);
}

function setLastUpdated() {
  UI.lastUpdated.textContent = new Date().toLocaleString();
}

function shortAddr(addr) {
  if (!addr) return "—";
  return addr.slice(0, 6) + "…" + addr.slice(-4);
}

function setDisconnected() {
  provider = null;
  signer = null;
  activeProviderType = null;

  UI.connStatus.textContent = "DISCONNECTED";
  UI.connStatus.style.borderColor = "rgba(255,255,255,0.14)";

  UI.walletAddress.textContent = "—";
  UI.walletNetwork.textContent = "—";
  UI.walletBalance.textContent = "—";

  UI.providerName.textContent = "—";
  UI.chainId.textContent = "—";

  UI.accountsList.innerHTML = `<div class="loading">Connect a wallet to load accounts…</div>`;

  UI.btnDisconnect.disabled = true;
  UI.btnSend.disabled = true;
  UI.sendHint.textContent = "Connect a wallet to enable sending.";
}

async function updateAccountsList() {
  if (!provider) return;

  try {
    const accounts = await provider.listAccounts();
    if (!accounts || accounts.length === 0) {
      UI.accountsList.innerHTML = `<div class="loading">No accounts returned.</div>`;
      return;
    }

    const rows = await Promise.all(accounts.map(async (a) => {
      const bal = await provider.getBalance(a);
      const eth = Number(ethers.utils.formatEther(bal)).toFixed(6);
      return { addr: a, eth };
    }));

    UI.accountsList.innerHTML = rows.map((r) => `
      <div class="account-row">
        <div class="account-left">
          <div class="account-addr mono">${r.addr}</div>
          <div class="subtle">Short: ${shortAddr(r.addr)}</div>
        </div>
        <div class="account-bal mono">${r.eth} ETH</div>
      </div>
    `).join("");
  } catch (e) {
    console.error(e);
    UI.accountsList.innerHTML = `<div class="loading">Failed to load accounts.</div>`;
  }
}

async function updateWalletUI() {
  if (!provider || !signer) return;

  const addr = await signer.getAddress();
  const net = await provider.getNetwork();
  const bal = await provider.getBalance(addr);

  UI.walletAddress.textContent = `${shortAddr(addr)}  (${addr})`;
  UI.walletNetwork.textContent = `${net.name || "unknown"} (chainId ${net.chainId})`;
  UI.walletBalance.textContent = `${Number(ethers.utils.formatEther(bal)).toFixed(6)} ETH`;

  UI.providerName.textContent = activeProviderType === "metamask" ? "MetaMask" : "Coinbase Wallet";
  UI.chainId.textContent = String(net.chainId);

  UI.connStatus.textContent = "CONNECTED";
  UI.connStatus.style.borderColor = "rgba(124,255,234,0.35)";

  UI.btnDisconnect.disabled = false;
  UI.btnSend.disabled = false;
  UI.sendHint.textContent = "Transactions will prompt inside your connected wallet.";

  await updateAccountsList();
}

function initCoinbaseSDK() {
  const sdk = new CoinbaseWalletSDK({
    appName: "Neon Vault Dashboard",
    appLogoUrl: "https://wallet.coinbase.com/assets/images/coinbase-wallet-logo.png",
    darkMode: true,
  });

  cbWalletProvider = sdk.makeWeb3Provider("https://cloudflare-eth.com", 1);
}

async function connectMetaMask() {
  if (!window.ethereum) {
    toast("No injected wallet found. Install MetaMask.");
    return;
  }

  try {
    await window.ethereum.request({ method: "eth_requestAccounts" });

    provider = new ethers.providers.Web3Provider(window.ethereum, "any");
    signer = provider.getSigner();
    activeProviderType = "metamask";

    window.ethereum.removeListener?.("accountsChanged", handleAccountsChanged);
    window.ethereum.removeListener?.("chainChanged", handleChainChanged);

    window.ethereum.on?.("accountsChanged", handleAccountsChanged);
    window.ethereum.on?.("chainChanged", handleChainChanged);

    await updateWalletUI();
    setLastUpdated();
    toast("MetaMask connected.");
  } catch (e) {
    console.error(e);
    toast(e?.message || "MetaMask connection failed.");
  }
}

async function connectCoinbaseWallet() {
  try {
    if (!cbWalletProvider) initCoinbaseSDK();

    await cbWalletProvider.request({ method: "eth_requestAccounts" });

    provider = new ethers.providers.Web3Provider(cbWalletProvider, "any");
    signer = provider.getSigner();
    activeProviderType = "coinbase";

    cbWalletProvider.removeListener?.("accountsChanged", handleAccountsChanged);
    cbWalletProvider.removeListener?.("chainChanged", handleChainChanged);

    cbWalletProvider.on?.("accountsChanged", handleAccountsChanged);
    cbWalletProvider.on?.("chainChanged", handleChainChanged);

    await updateWalletUI();
    setLastUpdated();
    toast("Coinbase Wallet connected.");
  } catch (e) {
    console.error(e);
    toast(e?.message || "Coinbase Wallet connection failed.");
  }
}

async function disconnectWallet() {
  try {
    if (activeProviderType === "coinbase" && cbWalletProvider?.close) {
      await cbWalletProvider.close();
    }
  } catch (_) {}

  setDisconnected();
  setLastUpdated();
  toast("Disconnected.");
}

async function handleAccountsChanged(accounts) {
  if (!accounts || accounts.length === 0) {
    setDisconnected();
    toast("Wallet disconnected.");
    return;
  }
  await updateWalletUI();
  setLastUpdated();
}

async function handleChainChanged() {
  await updateWalletUI();
  setLastUpdated();
}

async function sendEth() {
  if (!signer) return;

  const to = UI.sendTo.value.trim();
  const amt = UI.sendAmt.value.trim();

  if (!ethers.utils.isAddress(to)) {
    toast("Invalid recipient address.");
    return;
  }
  if (!amt || isNaN(Number(amt)) || Number(amt) <= 0) {
    toast("Enter a valid amount.");
    return;
  }

  try {
    UI.btnSend.disabled = true;
    toast("Opening wallet to confirm…");

    const tx = await signer.sendTransaction({
      to,
      value: ethers.utils.parseEther(amt),
    });

    toast("Transaction submitted.");
    await tx.wait(1);
    toast("Confirmed ✅");

    await updateWalletUI();
    setLastUpdated();
  } catch (e) {
    console.error(e);
    toast(e?.data?.message || e?.message || "Send failed.");
  } finally {
    UI.btnSend.disabled = false;
  }
}

/* ---------- Trending coins ---------- */
async function loadTrending() {
  UI.trendingRows.innerHTML = `<div class="loading">Loading trending coins…</div>`;
  try {
    const res = await fetch("https://api.coingecko.com/api/v3/search/trending", {
      headers: { "accept": "application/json" }
    });
    if (!res.ok) throw new Error(`CoinGecko error (${res.status})`);
    const data = await res.json();

    const coins = (data?.coins || []).map(x => x.item);
    if (!coins.length) {
      UI.trendingRows.innerHTML = `<div class="loading">No trending coins returned.</div>`;
      return;
    }

    UI.trendingRows.innerHTML = coins.slice(0, 15).map((c, i) => {
      const rank = c.market_cap_rank ?? "—";
      const sym = (c.symbol || "").toUpperCase();

      const geckoUrl = c.id
        ? `https://www.coingecko.com/en/coins/${encodeURIComponent(c.id)}`
        : `https://www.coingecko.com/`;

      const coinbaseUrl = `https://www.coinbase.com/price?query=${encodeURIComponent(c.name || sym || "")}`;

      return `
        <div class="trow trow-extended">
          <div class="badge">${i + 1}</div>
          <div class="coin">
            <img src="${c.small}" alt="${c.name}" />
            <div class="coin-name">${c.name}</div>
          </div>
          <div class="mono">${sym || "—"}</div>
          <div>${c.score ?? "—"}</div>
          <div>${rank}</div>
          <div class="row-actions">
            <button
              class="btn ghost"
              data-action="chart"
              data-geckoid="${encodeURIComponent(c.id || "")}"
              data-name="${encodeURIComponent(c.name || "")}"
              data-symbol="${encodeURIComponent(sym || "")}"
            >Chart</button>
            <a class="btn secondary" href="${coinbaseUrl}" target="_blank" rel="noopener">Buy</a>
            <a class="btn primary" href="${geckoUrl}" target="_blank" rel="noopener">Info</a>
          </div>
        </div>
      `;
    }).join("");

    setLastUpdated();
  } catch (e) {
    console.error(e);
    UI.trendingRows.innerHTML = `<div class="loading">Failed to load trending coins.</div>`;
    toast("Trending load failed (rate limit or network).");
  }
}

/* ---------- Ticker ---------- */
async function loadTicker() {
  try {
    const ids = TICKER_COINS.map(c => c.id).join(",");
    const url =
      `https://api.coingecko.com/api/v3/simple/price` +
      `?ids=${encodeURIComponent(ids)}` +
      `&vs_currencies=usd` +
      `&include_24hr_change=true`;

    const res = await fetch(url, { headers: { "accept": "application/json" } });
    if (!res.ok) throw new Error(`Ticker error ${res.status}`);
    const data = await res.json();

    const items = TICKER_COINS.map(c => {
      const row = data[c.id];
      if (!row) return null;
      const price = row.usd;
      const chg = row.usd_24h_change;
      const chgClass = (typeof chg === "number" && chg < 0) ? "neg" : "pos";
      const chgTxt = (typeof chg === "number")
        ? `${chg >= 0 ? "+" : ""}${chg.toFixed(2)}%`
        : "—";
      const priceTxt = (typeof price === "number")
        ? `$${price.toLocaleString(undefined, { maximumFractionDigits: price < 1 ? 6 : 2 })}`
        : "—";

      return `
        <span class="ticker-item">
          <span class="ticker-sym">${c.sym}</span>
          <span class="ticker-price">${priceTxt}</span>
          <span class="ticker-chg ${chgClass}">${chgTxt}</span>
        </span>
      `;
    }).filter(Boolean).join("");

    UI.tickerTrack.innerHTML = items + `<span style="width:24px;display:inline-block"></span>` + items;
    setLastUpdated();
  } catch (e) {
    console.error(e);
    UI.tickerTrack.innerHTML = `<span class="ticker-item">Ticker unavailable (rate limit / network)</span>`;
  }
}

/* ---------- World clocks ---------- */
function buildClocks() {
  UI.clockGrid.innerHTML = TIMEZONES.map((z, idx) => `
    <div class="clock-card" data-idx="${idx}">
      <div class="clock-left">
        <div class="clock-city">${z.city}</div>
        <div class="clock-tz mono">${z.tz}</div>
      </div>
      <div class="clock-right">
        <div class="clock-date" id="clockDate${idx}">—</div>
        <div class="clock-time mono" id="clockTime${idx}">—</div>
      </div>
    </div>
  `).join("");
}

function tickClocks() {
  const now = new Date();
  TIMEZONES.forEach((z, idx) => {
    const dateFmt = new Intl.DateTimeFormat(undefined, {
      timeZone: z.tz,
      weekday: "short",
      year: "numeric",
      month: "short",
      day: "2-digit",
    });

    const timeFmt = new Intl.DateTimeFormat(undefined, {
      timeZone: z.tz,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });

    const d = document.getElementById(`clockDate${idx}`);
    const t = document.getElementById(`clockTime${idx}`);
    if (d) d.textContent = dateFmt.format(now);
    if (t) t.textContent = timeFmt.format(now);
  });
}

/* ---------- Buy coin ---------- */
function openCoinbaseBuy(query) {
  const q = (query || "").trim();
  if (!q) return toast("Enter a coin name or symbol first.");
  window.open(`https://www.coinbase.com/price?query=${encodeURIComponent(q)}`, "_blank", "noopener");
}
function openGeckoSearch(query) {
  const q = (query || "").trim();
  if (!q) return toast("Enter a coin name or symbol first.");
  window.open(`https://www.coingecko.com/en/search?query=${encodeURIComponent(q)}`, "_blank", "noopener");
}

/* =======================
   CHARTS: 30D / 90D / YTD / 1Y / 3Y
   ======================= */

function openChartModal({ geckoId, name, symbol }) {
  selectedCoin = { geckoId, name, symbol };

  UI.chartCoinName.textContent = name || "Coin";
  UI.chartCoinSymbol.textContent = symbol ? symbol.toUpperCase() : "—";

  const geckoLink = geckoId
    ? `https://www.coingecko.com/en/coins/${encodeURIComponent(geckoId)}`
    : `https://www.coingecko.com/`;

  UI.chartGeckoLink.href = geckoLink;
  UI.chartBuyLink.href = `https://www.coinbase.com/price?query=${encodeURIComponent(name || symbol || "")}`;

  UI.chartStatus.textContent = "Loading chart…";

  UI.chartModal.classList.add("show");
  UI.chartModal.setAttribute("aria-hidden", "false");

  setActiveTF("30d");
  loadAndRenderChart("30d");
}

function closeChartModal() {
  UI.chartModal.classList.remove("show");
  UI.chartModal.setAttribute("aria-hidden", "true");
}

function setActiveTF(tf) {
  const btns = UI.timeframes.querySelectorAll(".tf");
  btns.forEach(b => b.classList.toggle("active", b.dataset.tf === tf));
}

function formatUsd(n) {
  if (typeof n !== "number" || Number.isNaN(n)) return "—";
  return n.toLocaleString(undefined, { style: "currency", currency: "USD", maximumFractionDigits: n < 1 ? 6 : 2 });
}

function formatDateLabel(ts) {
  const d = new Date(ts);
  return d.toLocaleDateString(undefined, { month: "short", day: "2-digit", year: "2-digit" });
}

function ytdRangeUnix() {
  const now = new Date();
  const start = new Date(now.getFullYear(), 0, 1);
  return {
    from: Math.floor(start.getTime() / 1000),
    to: Math.floor(now.getTime() / 1000),
  };
}

async function fetchCoinHistory(tf, geckoId) {
  if (!geckoId) throw new Error("Missing coin id");

  const vs = "usd";

  if (tf === "ytd") {
    const { from, to } = ytdRangeUnix();
    const url = `https://api.coingecko.com/api/v3/coins/${encodeURIComponent(geckoId)}/market_chart/range?vs_currency=${vs}&from=${from}&to=${to}`;
    const res = await fetch(url, { headers: { "accept": "application/json" } });
    if (!res.ok) throw new Error(`Chart fetch failed (${res.status})`);
    return res.json();
  }

  const days =
    tf === "30d" ? 30 :
    tf === "90d" ? 90 :
    tf === "1y"  ? 365 :
    tf === "3y"  ? 1095 : 30;

  const url = `https://api.coingecko.com/api/v3/coins/${encodeURIComponent(geckoId)}/market_chart?vs_currency=${vs}&days=${days}`;
  const res = await fetch(url, { headers: { "accept": "application/json" } });
  if (!res.ok) throw new Error(`Chart fetch failed (${res.status})`);
  return res.json();
}

function ensureChart() {
  if (coinChart) return coinChart;

  const ctx = UI.coinChartCanvas.getContext("2d");
  coinChart = new Chart(ctx, {
    type: "line",
    data: {
      labels: [],
      datasets: [{
        label: "Price (USD)",
        data: [],
        tension: 0.25,
        pointRadius: 0,
        borderWidth: 2,
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: { label: (ctx) => ` ${formatUsd(ctx.parsed.y)}` }
        }
      },
      scales: {
        x: { ticks: { maxTicksLimit: 8 } },
        y: {
          ticks: {
            callback: (val) => {
              const n = Number(val);
              if (Number.isNaN(n)) return val;
              return n >= 1000 ? `$${(n/1000).toFixed(1)}k` : `$${n.toFixed(n < 1 ? 4 : 2)}`;
            }
          }
        }
      }
    }
  });

  return coinChart;
}

async function loadAndRenderChart(tf) {
  if (!selectedCoin?.geckoId) return;

  try {
    UI.chartStatus.textContent = `Loading ${tf.toUpperCase()}…`;

    const data = await fetchCoinHistory(tf, selectedCoin.geckoId);
    const prices = data?.prices || [];

    if (!prices.length) {
      UI.chartStatus.textContent = "No chart data returned.";
      return;
    }

    const labels = prices.map(p => formatDateLabel(p[0]));
    const series = prices.map(p => p[1]);

    const ch = ensureChart();
    ch.data.labels = labels;
    ch.data.datasets[0].data = series;
    ch.update();

    const last = series[series.length - 1];
    UI.chartStatus.textContent = `${selectedCoin.name} • ${tf.toUpperCase()} • Last: ${formatUsd(last)}`;
    setLastUpdated();
  } catch (e) {
    console.error(e);
    UI.chartStatus.textContent = "Chart failed to load (rate limit / network).";
    toast("Chart load failed.");
  }
}

/* ---------- Refresh ---------- */
async function refreshAll() {
  if (provider && signer) await updateWalletUI();
  await Promise.all([loadTrending(), loadTicker()]);
  setLastUpdated();
}

/* UI wiring */
UI.btnConnectMM.addEventListener("click", connectMetaMask);
UI.btnConnectCB.addEventListener("click", connectCoinbaseWallet);
UI.btnDisconnect.addEventListener("click", disconnectWallet);
UI.btnRefresh.addEventListener("click", refreshAll);
UI.btnSend.addEventListener("click", sendEth);

UI.btnBuyCoinbase.addEventListener("click", () => openCoinbaseBuy(UI.buyQuery.value));
UI.btnBuyGecko.addEventListener("click", () => openGeckoSearch(UI.buyQuery.value));

/* Modal close */
UI.btnCloseChart.addEventListener("click", closeChartModal);
UI.chartModal.addEventListener("click", (e) => {
  const t = e.target;
  if (t?.dataset?.close === "1") closeChartModal();
});

/* Timeframe tab clicks */
UI.timeframes.addEventListener("click", (e) => {
  const btn = e.target.closest(".tf");
  if (!btn) return;
  const tf = btn.dataset.tf;
  setActiveTF(tf);
  loadAndRenderChart(tf);
});

/* Trending row clicks (Chart buttons) */
UI.trendingRows.addEventListener("click", (e) => {
  const btn = e.target.closest('button[data-action="chart"]');
  if (!btn) return;

  const geckoId = decodeURIComponent(btn.dataset.geckoid || "");
  const name = decodeURIComponent(btn.dataset.name || "");
  const symbol = decodeURIComponent(btn.dataset.symbol || "");

  openChartModal({ geckoId, name, symbol });
});

window.addEventListener("load", async () => {
  setDisconnected();

  buildClocks();
  tickClocks();
  setInterval(tickClocks, 1000);

  await loadTicker();
  await loadTrending();

  // refresh ticker every 60s
  setInterval(loadTicker, 60000);

  setLastUpdated();
});