import fs from "fs";

// Constants
const EVAL_START_DATE = "2024-01-01"; // Analyze performance from Jan 1, 2024 to present
const FETCH_START_DATE = "2023-11-01"; // Earlier date to precompute indicator SMAs so EVAL starts cleanly
const INITIAL_CAPITAL = 100000;

const FETCH_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/115.0.0.0 Safari/537.36",
  "Accept": "*/*"
};

// Interface definitions
interface Candle {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

interface ProcessedCandle extends Candle {
  volSMA: number;
  rvol: number;
  rsi: number;
  closeRatio: number;
  isAnt: boolean;
  antsCount: number;
}

interface StockResult {
  symbol: string;
  companyName: string;
  industry: string;
  totalTrades: number;
  wins: number;
  losses: number;
  winRate: number;
  strategyROI: number;
  buyAndHoldROI: number;
  outperformance: number;
  finalCapital: number;
  avgTradeReturn: number;
}

// Indicator Helpers
function computeAvgVolumes(volumes: number[], period: number = 20): number[] {
  const N = volumes.length;
  const avgVolumes = new Array(N).fill(0);
  let rollingSum = 0;
  for (let i = 0; i < N; i++) {
    rollingSum += volumes[i];
    if (i >= period) {
      rollingSum -= volumes[i - period];
      avgVolumes[i] = rollingSum / period;
    } else {
      avgVolumes[i] = rollingSum / (i + 1);
    }
  }
  return avgVolumes;
}

function computeRSI(closes: number[], period: number = 14): number[] {
  const rsiValues = new Array(closes.length).fill(50);
  if (closes.length <= period) return rsiValues;

  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= period; i++) {
    const change = closes[i] - closes[i - 1];
    if (change > 0) gains += change;
    else losses -= change;
  }

  let avgGain = gains / period;
  let avgLoss = losses / period;
  rsiValues[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + (avgGain / avgLoss));

  for (let i = period + 1; i < closes.length; i++) {
    const change = closes[i] - closes[i - 1];
    const gain = change > 0 ? change : 0;
    const loss = change < 0 ? -change : 0;

    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;

    if (avgLoss === 0) {
      rsiValues[i] = 100;
    } else {
      const rs = avgGain / avgLoss;
      rsiValues[i] = 100 - 100 / (1 + rs);
    }
  }
  return rsiValues;
}

// Fetch list of symbols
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
        // parts[0]: Company, parts[1]: Industry, parts[2]: Symbol
        stocks.push({
          companyName: parts[0].replace(/"/g, ""),
          industry: parts[1].replace(/"/g, ""),
          symbol: `${parts[2].replace(/"/g, "").trim()}.NS`
        });
      }
    }
    return stocks;
  } catch (err: any) {
    console.error("Failed to load Nifty 500 CSV from NSE, fallback locally... Error:", err.message);
    return [];
  }
}

// Backtest a single stock symbol
async function backtestStock(
  symbol: string,
  companyName: string,
  industry: string
): Promise<StockResult | null> {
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
    const opens: (number | null)[] = indicators.open || [];
    const highs: (number | null)[] = indicators.high || [];
    const lows: (number | null)[] = indicators.low || [];
    const closes: (number | null)[] = indicators.close || [];
    const volumes: (number | null)[] = indicators.volume || [];

    if (timestamps.length === 0) return null;

    // Clean raw data
    const rawCandles: Candle[] = [];
    for (let i = 0; i < timestamps.length; i++) {
      const o = opens[i];
      const h = highs[i];
      const l = lows[i];
      const c = closes[i];
      const v = volumes[i];
      if (o !== null && h !== null && l !== null && c !== null && v !== null) {
        const formattedDate = new Date(timestamps[i] * 1000).toISOString().split("T")[0];
        rawCandles.push({
          date: formattedDate,
          open: o,
          high: h,
          low: l,
          close: c,
          volume: v
        });
      }
    }

    if (rawCandles.length < 30) return null;

    // Compute indicators
    const closesArr = rawCandles.map(rc => rc.close);
    const volumesArr = rawCandles.map(rc => rc.volume);
    const volSMAArr = computeAvgVolumes(volumesArr, 20);
    const rsiArr = computeRSI(closesArr, 14);

    const processedCandles: ProcessedCandle[] = rawCandles.map((rc, idx) => {
      const volSMA = volSMAArr[idx];
      const rvol = volSMA > 0 ? rc.volume / volSMA : 1.0;
      const rsi = rsiArr[idx];

      const highLowDiff = rc.high - rc.low;
      const closeRatio = highLowDiff > 0 ? (rc.close - rc.low) / highLowDiff : 0.5;

      const prevClose = idx > 0 ? closesArr[idx - 1] : rc.open;
      const isMom = rc.close > prevClose && rsi >= 49;
      const isVol = rvol >= 1.5;
      const isPrice = closeRatio >= 0.5;

      const isAnt = isMom && isVol && isPrice;

      return {
        ...rc,
        volSMA,
        rvol,
        rsi,
        closeRatio,
        isAnt,
        antsCount: 0
      };
    });

    // Compute rolling Ants count (15 day window)
    const LOOKBACK = 15;
    for (let i = 0; i < processedCandles.length; i++) {
      let sum = 0;
      const startIdx = Math.max(0, i - LOOKBACK + 1);
      for (let j = startIdx; j <= i; j++) {
        if (processedCandles[j].isAnt) sum++;
      }
      processedCandles[i].antsCount = sum;
    }

    // Filter to start evaluating from EVAL_START_DATE
    const evalStartIdx = processedCandles.findIndex(c => c.date >= EVAL_START_DATE);
    if (evalStartIdx === -1 || evalStartIdx >= processedCandles.length - 1) return null;

    // Run Strategy Backtest Simulation (ANTS count >= 4 is a standard trigger for healthy trading frequency)
    const TRIGGER_THRESHOLD = 4;
    let capital = INITIAL_CAPITAL;
    let inTrade = false;
    let entryPrice = 0;
    let entryIdx = -1;
    let quantity = 0;

    const completedTrades: number[] = []; // store returns in %

    for (let i = evalStartIdx; i < processedCandles.length; i++) {
      const today = processedCandles[i];
      const yesterday = processedCandles[i - 1];

      if (!inTrade) {
        if (today.antsCount >= TRIGGER_THRESHOLD) {
          inTrade = true;
          entryPrice = today.close;
          entryIdx = i;
          quantity = capital / entryPrice;
          capital = 0;
        }
      } else {
        if (i > entryIdx) {
          // Exit on Ryan's trailing Stop Loss: Close below yesterday's low
          if (today.close < yesterday.low) {
            inTrade = false;
            const exitPrice = today.close;
            const tradePct = ((exitPrice - entryPrice) / entryPrice) * 100;
            completedTrades.push(tradePct);
            capital = quantity * exitPrice;
            quantity = 0;
          }
        }
      }
    }

    // Resolve active trade at the end for final account balance calculation
    if (inTrade) {
      const exitPrice = processedCandles[processedCandles.length - 1].close;
      const tradePct = ((exitPrice - entryPrice) / entryPrice) * 100;
      completedTrades.push(tradePct);
      capital = quantity * exitPrice;
    }

    const totalTrades = completedTrades.length;
    const wins = completedTrades.filter(r => r > 0).length;
    const losses = totalTrades - wins;
    const winRate = totalTrades > 0 ? (wins / totalTrades) * 100 : 0;
    const strategyROI = ((capital - INITIAL_CAPITAL) / INITIAL_CAPITAL) * 100;

    const startPrice = processedCandles[evalStartIdx].close;
    const endPrice = processedCandles[processedCandles.length - 1].close;
    const buyAndHoldROI = ((endPrice - startPrice) / startPrice) * 100;
    const outperformance = strategyROI - buyAndHoldROI;

    const avgTradeReturn = totalTrades > 0 ? completedTrades.reduce((a, b) => a + b, 0) / totalTrades : 0;

    return {
      symbol: symbol.replace(".NS", ""),
      companyName,
      industry,
      totalTrades,
      wins,
      losses,
      winRate,
      strategyROI,
      buyAndHoldROI,
      outperformance,
      finalCapital: capital,
      avgTradeReturn
    };
  } catch (err) {
    return null;
  }
}

// Run the full backtest pipeline in batches
async function run() {
  console.log("=== STARTING BACKEND NIFTY 500 RYAN MVP STRATEGY SCREENER ===");
  const stocks = await getSymbols();
  if (stocks.length === 0) {
    console.error("Could not load any stock list.");
    return;
  }

  console.log(`Loaded ${stocks.length} stock symbols from Nifty 500 CSV representation.`);
  console.log(`Backtest range: Jan 1, 2024 to present.`);
  console.log(`Processing symbols in concurrent batches for maximum performance without rate limits...`);

  const results: StockResult[] = [];
  const BATCH_SIZE = 35;

  for (let i = 0; i < stocks.length; i += BATCH_SIZE) {
    const batch = stocks.slice(i, i + BATCH_SIZE);
    
    // Process batch concurrently
    const batchPromises = batch.map(s => backtestStock(s.symbol, s.companyName, s.industry));
    const batchResults = await Promise.all(batchPromises);

    for (const r of batchResults) {
      if (r !== null) {
        results.push(r);
      }
    }
    
    if (results.length % 100 === 0 || i + BATCH_SIZE >= stocks.length) {
      console.log(`Progress: Screened and processed ${results.length} stocks out of Nifty 500.`);
    }
  }

  console.log(`\nScreening of ${results.length} valid stocks completed successfully! Let's generate the breakdown:`);

  // Sort and extract analytical arrays
  const sortedByROI = [...results].sort((a, b) => b.strategyROI - a.strategyROI);
  const sortedByOutperformance = [...results].sort((a, b) => b.outperformance - a.outperformance);
  
  const stocksWithTrades = results.filter(r => r.totalTrades > 0);
  const profitableStocks = stocksWithTrades.filter(r => r.strategyROI > 0);
  const outperformingStocks = stocksWithTrades.filter(r => r.outperformance > 0);

  // General global statistics
  const totalWithAnyTrades = stocksWithTrades.length;
  const avgTradesCount = totalWithAnyTrades > 0 ? stocksWithTrades.reduce((sum, r) => sum + r.totalTrades, 0) / totalWithAnyTrades : 0;
  const overallAvgROI = totalWithAnyTrades > 0 ? stocksWithTrades.reduce((sum, r) => sum + r.strategyROI, 0) / totalWithAnyTrades : 0;
  const overallAvgBH = totalWithAnyTrades > 0 ? stocksWithTrades.reduce((sum, r) => sum + r.buyAndHoldROI, 0) / totalWithAnyTrades : 0;

  const reportLines: string[] = [];
  reportLines.push("=======================================================");
  reportLines.push("🏆 TOP 15 PERFECT PERFORMING STOCKS (Highest Strategy ROI)");
  reportLines.push("=======================================================");
  
  sortedByROI.slice(0, 15).forEach((r, idx) => {
    reportLines.push(`${idx + 1}. Symbol: ${r.symbol} | Company: ${r.companyName} | Industry: ${r.industry} | Trades: ${r.totalTrades} | WinRate: ${r.winRate.toFixed(1)}% | Strategy ROI: ${r.strategyROI.toFixed(1)}% | Buy&Hold: ${r.buyAndHoldROI.toFixed(1)}% | Alpha: ${r.outperformance.toFixed(1)}%`);
  });

  reportLines.push("\n=======================================================");
  reportLines.push("🔥 TOP 15 ALPHA PRODUCERS (Highest Outperformance vs Buy&Hold)");
  reportLines.push("=======================================================");
  sortedByOutperformance.slice(0, 15).forEach((r, idx) => {
    reportLines.push(`${idx + 1}. Symbol: ${r.symbol} | Company: ${r.companyName} | Trades: ${r.totalTrades} | WinRate: ${r.winRate.toFixed(1)}% | Strategy ROI: ${r.strategyROI.toFixed(1)}% | Buy&Hold: ${r.buyAndHoldROI.toFixed(1)}% | Alpha: ${r.outperformance.toFixed(1)}%`);
  });

  reportLines.push("\n=======================================================");
  reportLines.push("📉 WORST 10 STOCKS (Typical stop-loss whipsaw)");
  reportLines.push("=======================================================");
  sortedByROI.slice(-10).reverse().forEach((r, idx) => {
    reportLines.push(`${idx + 1}. Symbol: ${r.symbol} | Company: ${r.companyName} | Trades: ${r.totalTrades} | Strategy ROI: ${r.strategyROI.toFixed(1)}% | Buy&Hold: ${r.buyAndHoldROI.toFixed(1)}%`);
  });

  reportLines.push("\n=======================================================");
  reportLines.push("📊 GLOBAL STRATEGY ANALYSIS & STATS summary");
  reportLines.push("=======================================================");
  reportLines.push(`- Screened Stocks in Nifty 500: ${results.length}`);
  reportLines.push(`- Stocks with active trading signals: ${totalWithAnyTrades}`);
  reportLines.push(`- Average trades executed per stock: ${avgTradesCount.toFixed(1)}`);
  reportLines.push(`- Profitable stocks with strategy (> 0% ROI): ${profitableStocks.length} (${((profitableStocks.length / totalWithAnyTrades) * 100).toFixed(1)}%)`);
  reportLines.push(`- Alpha outperforming stocks (> Buy-and-Hold): ${outperformingStocks.length} (${((outperformingStocks.length / totalWithAnyTrades) * 100).toFixed(1)}%)`);
  reportLines.push(`- Overall Average Strategy ROI: ${overallAvgROI.toFixed(2)}%`);
  reportLines.push(`- Overall Average Buy-and-Hold ROI: ${overallAvgBH.toFixed(2)}%`);

  fs.writeFileSync("nifty_final_report.txt", reportLines.join("\n"));
  console.log("Written full results to nifty_final_report.txt");
  console.log("\n=== PIPELINE RUN FINISHED SUCCESS ===");
}

run();
