import fs from "fs";

// Dates
const EVAL_START_DATE = "2021-06-20"; // Evaluate trading starting 5 years ago
const FETCH_START_DATE = "2020-09-01"; // Fetch earlier data for indicators warm-up (up to 200 EMA)
const INITIAL_CAPITAL = 100000;

const FETCH_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/115.0.0.0 Safari/537.36",
  "Accept": "*/*"
};

interface Candle {
  date: string;
  close: number;
}

interface CrossoverResult {
  symbol: string;
  companyName: string;
  industry: string;
  bestFast: number;
  bestSlow: number;
  bestROI: number;
  tradesCount: number;
  winRate: number;
  buyAndHoldROI: number;
}

// EMA calculator
function computeEMA(closes: number[], period: number): number[] {
  const N = closes.length;
  const ema = new Array(N).fill(0);
  if (N === 0) return ema;

  // Start initial value as simple average for period 
  let sum = 0;
  const limit = Math.min(period, N);
  for (let i = 0; i < limit; i++) {
    sum += closes[i];
  }
  const startVal = sum / limit;
  ema[limit - 1] = startVal;
  for (let i = 0; i < limit - 1; i++) {
    ema[i] = closes[i]; // fallback
  }

  const k = 2 / (period + 1);
  for (let i = limit; i < N; i++) {
    ema[i] = (closes[i] - ema[i - 1]) * k + ema[i - 1];
  }
  return ema;
}

// Get the Nifty 500 stock list from NSE URL
async function getSymbols(): Promise<{ symbol: string; companyName: string; industry: string }[]> {
  const url = "https://nsearchives.nseindia.com/content/indices/ind_nifty500list.csv";
  try {
    const res = await fetch(url, { headers: FETCH_HEADERS });
    if (!res.ok) throw new Error(`HTTP status ${res.status}`);
    const text = await res.text();
    const lines = text.split("\n").map(l => l.trim()).filter(l => l.length > 0);
    
    // Skip header line
    const stocks: { symbol: string; companyName: string; industry: string }[] = [];
    for (let i = 1; i < lines.length; i++) {
      const parts = lines[i].split(",");
      if (parts.length >= 3) {
        stocks.push({
          companyName: parts[0].replace(/"/g, "").trim(),
          industry: parts[1].replace(/"/g, "").trim(),
          symbol: `${parts[2].replace(/"/g, "").trim()}.NS`
        });
      }
    }
    return stocks;
  } catch (err: any) {
    console.error("Failed to load Nifty 500 dataset from NSE, error:", err.message);
    return [];
  }
}

// Simulate a cross-over strategy for a specific fast and slow lookback
function runCrossoverSimulation(
  candles: Candle[],
  evalStartIndex: number,
  fastEMA: number[],
  slowEMA: number[]
): { roi: number; tradesCount: number; winRate: number } {
  let capital = INITIAL_CAPITAL;
  let inTrade = false;
  let entryPrice = 0;
  let quantity = 0;
  let trades = 0;
  let wins = 0;

  for (let i = evalStartIndex; i < candles.length; i++) {
    const todayFast = fastEMA[i];
    const todaySlow = slowEMA[i];
    const prevFast = fastEMA[i - 1];
    const prevSlow = slowEMA[i - 1];

    if (!prevFast || !prevSlow || !todayFast || !todaySlow) continue;

    const price = candles[i].close;

    if (!inTrade) {
      // Golden Cross: Fast crosses above Slow
      if (prevFast <= prevSlow && todayFast > todaySlow) {
        inTrade = true;
        entryPrice = price;
        quantity = capital / price;
        capital = 0;
        trades++;
      }
    } else {
      // Death Cross: Fast crosses below Slow
      if (prevFast >= prevSlow && todayFast < todaySlow) {
        inTrade = false;
        const exitPrice = price;
        const tradeReturn = (exitPrice - entryPrice) / entryPrice;
        if (tradeReturn > 0) wins++;
        capital = quantity * exitPrice;
        quantity = 0;
      }
    }
  }

  // Liquidate active trade at the very end to match final evaluation capital
  if (inTrade) {
    const exitPrice = candles[candles.length - 1].close;
    const tradeReturn = (exitPrice - entryPrice) / entryPrice;
    if (tradeReturn > 0) wins++;
    capital = quantity * exitPrice;
  }

  const roi = ((capital - INITIAL_CAPITAL) / INITIAL_CAPITAL) * 100;
  const winRate = trades > 0 ? (wins / trades) * 100 : 0;

  return { roi, tradesCount: trades, winRate };
}

// Optimize a single symbol over all potential crossovers
async function optimizeStockCrossovers(
  symbol: string,
  companyName: string,
  industry: string
): Promise<CrossoverResult | null> {
  const startUnix = Math.floor(new Date(FETCH_START_DATE).getTime() / 1000);
  const endUnix = Math.floor(Date.now() / 1000);
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${startUnix}&period2=${endUnix}&interval=1d`;

  try {
    const res = await fetch(url, { headers: FETCH_HEADERS });
    if (!res.ok) return null;
    const body: any = await res.json();
    const chart = body?.chart?.result?.[0];
    if (!chart) return null;

    const timestamps: number[] = chart.timestamp || [];
    const indicators = chart.indicators?.quote?.[0] || {};
    const closes: (number | null)[] = indicators.close || [];

    if (timestamps.length === 0) return null;

    // Filter out null closes
    const candles: Candle[] = [];
    for (let i = 0; i < timestamps.length; i++) {
      const c = closes[i];
      if (c !== null && c !== undefined) {
        const formattedDate = new Date(timestamps[i] * 1000).toISOString().split("T")[0];
        candles.push({ date: formattedDate, close: c });
      }
    }

    if (candles.length < 150) return null;

    // Find the starting index for our 5 year evaluation window
    const evalStartIndex = candles.findIndex(c => c.date >= EVAL_START_DATE);
    if (evalStartIndex === -1 || evalStartIndex >= candles.length - 10) return null;

    // Candidate parameters
    const candidatePairs = [
      { fast: 5, slow: 20 },
      { fast: 10, slow: 20 },
      { fast: 10, slow: 50 },
      { fast: 20, slow: 50 },
      { fast: 20, slow: 100 },
      { fast: 20, slow: 200 },
      { fast: 30, slow: 100 },
      { fast: 50, slow: 100 },
      { fast: 50, slow: 200 }
    ];

    let bestROI = -999999;
    let bestFast = 5;
    let bestSlow = 20;
    let bestTradesCount = 0;
    let bestWinRate = 0;

    const closesArr = candles.map(c => c.close);

    // Warm up/compute EMAs for all parameters first
    const emasMap = new Map<number, number[]>();
    const allPeriods = Array.from(new Set(candidatePairs.flatMap(p => [p.fast, p.slow])));
    for (const p of allPeriods) {
      emasMap.set(p, computeEMA(closesArr, p));
    }

    for (const pair of candidatePairs) {
      const fastEMAAny = emasMap.get(pair.fast)!;
      const slowEMAAny = emasMap.get(pair.slow)!;

      const sim = runCrossoverSimulation(candles, evalStartIndex, fastEMAAny, slowEMAAny);
      if (sim.roi > bestROI && sim.tradesCount > 0) {
        bestROI = sim.roi;
        bestFast = pair.fast;
        bestSlow = pair.slow;
        bestTradesCount = sim.tradesCount;
        bestWinRate = sim.winRate;
      }
    }

    if (bestROI === -999999) return null; // No trades executed

    // Buy & Hold ROI over the 5 years
    const startPrice = candles[evalStartIndex].close;
    const endPrice = candles[candles.length - 1].close;
    const buyAndHoldROI = ((endPrice - startPrice) / startPrice) * 100;

    return {
      symbol: symbol.replace(".NS", ""),
      companyName,
      industry,
      bestFast,
      bestSlow,
      bestROI,
      tradesCount: bestTradesCount,
      winRate: bestWinRate,
      buyAndHoldROI
    };
  } catch (err: any) {
    return null;
  }
}

async function runOptimization() {
  console.log("=== STARTING NIFTY 500 MOVING AVERAGE CROSSOVER OPTIMIZATION ===");
  const stocks = await getSymbols();
  if (stocks.length === 0) {
    console.error("Could not load any stock list.");
    return;
  }

  console.log(`Loaded ${stocks.length} stock symbols.`);
  console.log(`Backtest range: Last 5 Years (Evaluated from June 20, 2021 to June 20, 2026).`);
  console.log(`Analyzing best Exponential Moving Average (EMA) cross-over combination for each individual stock...`);

  const results: CrossoverResult[] = [];
  const BATCH_SIZE = 35;

  for (let i = 0; i < stocks.length; i += BATCH_SIZE) {
    const batch = stocks.slice(i, i + BATCH_SIZE);
    const batchPromises = batch.map(s => optimizeStockCrossovers(s.symbol, s.companyName, s.industry));
    const batchResults = await Promise.all(batchPromises);

    for (const r of batchResults) {
      if (r !== null) {
        results.push(r);
      }
    }
    
    if (results.length % 100 === 0 || i + BATCH_SIZE >= stocks.length) {
      console.log(`Progress: Optimized crossovers for ${results.length} stocks out of Nifty 500.`);
    }
  }

  console.log(`\nCrossover optimization completed successfully for ${results.length} stocks! Ranking results...`);

  // Sort by Best Crossover ROI
  const sortedByROI = [...results].sort((a, b) => b.bestROI - a.bestROI);

  // Generate Report lines
  const reportLines: string[] = [];
  reportLines.push("=========================================================================");
  reportLines.push("🏆 NIFTY 500 - HIGHEST PERFORMING BEST CROSSOVER STRATEGIES (TOP 50 STOCKS)");
  reportLines.push("=========================================================================");
  reportLines.push("Evaluated Period: 5 Years (June 20, 2021 - June 20, 2026)");
  reportLines.push("Entry on Bullish EMA Crossover | Exit on Bearish EMA Crossover (Full compounding, single stock)\n");

  sortedByROI.slice(0, 50).forEach((r, idx) => {
    const outperformance = r.bestROI - r.buyAndHoldROI;
    reportLines.push(
      `${(idx + 1).toString().padStart(2, '0')}. Symbol: ${r.symbol.padEnd(12)} ` +
      `| Company: ${r.companyName.substring(0, 30).padEnd(30)} ` +
      `| Best Combo: ${r.bestFast} / ${r.bestSlow} EMA ` +
      `| ROI: ${r.bestROI.toFixed(1).padStart(7)}% ` +
      `| B&H ROI: ${r.buyAndHoldROI.toFixed(1).padStart(7)}% ` +
      `| Alpha: ${(outperformance >= 0 ? "+" : "")}${outperformance.toFixed(1)}% ` +
      `| Trades: ${r.tradesCount.toString().padStart(3)} ` +
      `| WinRate: ${r.winRate.toFixed(1)}%`
    );
  });

  // Calculate Global average optimization statistics
  const totalWithTrades = results.length;
  const overallAvgOptimizedROI = results.reduce((sum, r) => sum + r.bestROI, 0) / totalWithTrades;
  const overallAvgBH = results.reduce((sum, r) => sum + r.buyAndHoldROI, 0) / totalWithTrades;
  const beatsBHCount = results.filter(r => r.bestROI > r.buyAndHoldROI).length;

  reportLines.push("\n=========================================================================");
  reportLines.push("📊 GLOBAL NIFTY 500 CROSSOVER OPTIMIZATION INSIGHTS Summary");
  reportLines.push("=========================================================================");
  reportLines.push(`- Total valid active stocks backtested: ${totalWithTrades}`);
  reportLines.push(`- Average ROI of each stock's customized best crossover strategy: ${overallAvgOptimizedROI.toFixed(2)}%`);
  reportLines.push(`- Average ROI of Buy and Hold over the same 5-year period: ${overallAvgBH.toFixed(2)}%`);
  reportLines.push(`- Number of stocks where customized crossover beat Buy & Hold: ${beatsBHCount} (${((beatsBHCount / totalWithTrades) * 100).toFixed(1)}%)`);
  reportLines.push("=========================================================================");

  fs.writeFileSync("nifty_best_crossover_report.txt", reportLines.join("\n"));
  console.log("Full Report written to nifty_best_crossover_report.txt successfully!");
}

runOptimization();
