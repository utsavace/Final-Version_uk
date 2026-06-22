import fs from "fs";

const FETCH_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/115.0.0.0 Safari/537.36",
  "Accept": "*/*"
};

// Fit prices to a quadratic parabola: y = ax^2 + bx + c
function fitParabolicCurve(prices: number[]): { a: number; b: number; c: number; rSq: number; vertexIndex: number } {
  const n = prices.length;
  if (n < 15) return { a: 0, b: 0, c: 0, rSq: 0, vertexIndex: 0 };

  let sumX = 0, sumX2 = 0, sumX3 = 0, sumX4 = 0;
  let sumY = 0, sumXY = 0, sumX2Y = 0;

  for (let i = 0; i < n; i++) {
    const x = i;
    const x2 = x * x;
    const x3 = x2 * x;
    const x4 = x3 * x;

    sumX += x;
    sumX2 += x2;
    sumX3 += x3;
    sumX4 += x4;

    sumY += prices[i];
    sumXY += x * prices[i];
    sumX2Y += x2 * prices[i];
  }

  const det = sumX4 * (sumX2 * n - sumX * sumX) - sumX3 * (sumX3 * n - sumX2 * sumX) + sumX2 * (sumX3 * sumX - sumX2 * sumX2);

  if (Math.abs(det) < 1e-6) {
    return { a: 0, b: 0, c: 0, rSq: 0, vertexIndex: 0 };
  }

  const detA = sumX2Y * (sumX2 * n - sumX * sumX) - sumX3 * (sumXY * n - sumY * sumX) + sumX2 * (sumXY * sumX - sumY * sumX2);
  const detB = sumX4 * (sumXY * n - sumY * sumX) - sumX2Y * (sumX3 * n - sumX2 * sumX) + sumX2 * (sumX3 * sumY - sumX2 * sumXY);
  const detC = sumX4 * (sumX2 * sumY - sumX * sumXY) - sumX3 * (sumX3 * sumY - sumX2 * sumXY) + sumX2Y * (sumX3 * sumX - sumX2 * sumX2);

  const a = detA / det;
  const b = detB / det;
  const c = detC / det;

  let totSS = 0;
  let resSS = 0;
  const meanY = sumY / n;

  for (let i = 0; i < n; i++) {
    const fitted = a * i * i + b * i + c;
    totSS += Math.pow(prices[i] - meanY, 2);
    resSS += Math.pow(prices[i] - fitted, 2);
  }

  const rSq = totSS > 0 ? (1 - resSS / totSS) : 0;
  const vertexIndex = a !== 0 ? -b / (2 * a) : 0;

  return { a, b, c, rSq, vertexIndex: Math.round(vertexIndex) };
}

// 20-day Simple Moving Average for Volume
function computeVolSMA20(volumes: number[]): number[] {
  const sma: number[] = [];
  let sum = 0;
  for (let i = 0; i < volumes.length; i++) {
    sum += volumes[i];
    if (i >= 20) {
      sum -= volumes[i - 20];
      sma.push(sum / 20);
    } else {
      sma.push(sum / (i + 1));
    }
  }
  return sma;
}

interface Trade {
  symbol: string;
  entryDate: string;
  entryPrice: number;
  exitPrice: number;
  returnPct: number;
  exitReason: string;
}

const tickers = [
  "CDSL.NS", "SJVN.NS", "HUDCO.NS", "RAILTEL.NS", "HFCL.NS",
  "IRB.NS", "NBCC.NS", "NCC.NS", "MANAPPURAM.NS", "KARURVYSYA.NS",
  "ZENSARTECH.NS", "CYIENT.NS", "CAMS.NS", "JINDALSAW.NS", "PNCINFRA.NS",
  "MINDACORP.NS", "HEG.NS", "GRAVITA.NS", "ANANTRAJ.NS", "EIDPARRY.NS",
  "ROUTE.NS", "NOCIL.NS", "TV18BRDCST.NS", "SULA.NS", "RITES.NS",
  "ALOKINDS.NS", "KFINTECH.NS", "KSB.NS", "TEJASNET.NS", "RKFORGE.NS",
  "HBLPOWER.NS", "SANGHVIMOV.NS", "PRUDENT.NS", "GATEWAY.NS", "RAMCOIND.NS"
];

async function runBacktest() {
  console.log("=== ROUNDING BOTTOM WITH MULTIPLE BULK VOLUME BREAKOUT COEFFICIENTS BACKTESTER ===");
  console.log(`Analyzing ${tickers.length} major Indian SMALL-CAP stock symbols over 1.5 year lookback...`);

  const tradesA: Trade[] = []; // No breakout volume check
  const tradesB11: Trade[] = []; // >= 1.1x volume spike
  const tradesB12: Trade[] = []; // >= 1.2x volume spike
  const tradesB13: Trade[] = []; // >= 1.3x volume spike
  const tradesB14: Trade[] = []; // >= 1.4x volume spike
  const tradesB15: Trade[] = []; // >= 1.5x volume spike

  const startUnix = Math.floor((Date.now() - 365 * 1.5 * 24 * 60 * 60 * 1000) / 1000);
  const endUnix = Math.floor(Date.now() / 1000);

  for (const ticker of tickers) {
    try {
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?period1=${startUnix}&period2=${endUnix}&interval=1d`;
      const res = await fetch(url, { headers: FETCH_HEADERS });
      if (!res.ok) {
        console.warn(`Failed to fetch for ${ticker} (status ${res.status})`);
        continue;
      }
      const data: any = await res.json();
      const result = data?.chart?.result?.[0];
      if (!result || !result.timestamp) continue;

      const timestamps = result.timestamp;
      const quote = result.indicators.quote[0];
      const dates = timestamps.map((ts: number) => new Date(ts * 1000).toISOString().split("T")[0]);
      
      const prices = quote.close as (number | null)[];
      const volumes = quote.volume as (number | null)[];

      const candles: { date: string; close: number; volume: number }[] = [];
      for (let i = 0; i < dates.length; i++) {
        if (prices[i] !== null && prices[i] !== undefined && volumes[i] !== null && volumes[i] !== undefined) {
          candles.push({ date: dates[i], close: prices[i]!, volume: volumes[i]! });
        }
      }

      if (candles.length < 220) continue; // Minimum 1 year data required

      const C = candles.length;
      const volumesArray = candles.map(c => c.volume);
      const volSMA20 = computeVolSMA20(volumesArray);

      // We run simulation day-by-day starting at 180 (for 180-day rounding window)
      for (let t = 180; t < C - 25; t++) {
        const window = candles.slice(t - 180, t + 1);
        const winPrices = window.map(w => w.close);
        const winVolumes = window.map(w => w.volume);
        
        const currentPrice = window[window.length - 1].close;
        const currentVolume = window[window.length - 1].volume;
        const currentVolSMA = volSMA20[t];

        const maxPrice = Math.max(...winPrices);
        
        // 1. Parabolic Fit
        const { a, rSq, vertexIndex } = fitParabolicCurve(winPrices);
        const isCup = a > 0;
        const isFitted = rSq >= 0.50;
        
        // Vertex is reasonably centered (symmetrical)
        const midStart = Math.round(181 * 0.25);
        const midEnd = Math.round(181 * 0.75);
        const isSymmetric = vertexIndex >= midStart && vertexIndex <= midEnd;

        // Near breakout (top 18% of max)
        const isBreakoutStage = currentPrice >= (maxPrice * 0.82);

        // Dry middle accumulation (dry volume ratio >= 1.2)
        const third = Math.floor(181 / 3);
        const volLeft = winVolumes.slice(0, third);
        const volMid = winVolumes.slice(third, 2 * third);
        const volRight = winVolumes.slice(2 * third);
        const meanVolLeft = volLeft.reduce((s, v) => s + v, 0) / (volLeft.length || 1);
        const meanVolMid = volMid.reduce((s, v) => s + v, 0) / (volMid.length || 1);
        const meanVolRight = volRight.reduce((s, v) => s + v, 0) / (volRight.length || 1);
        const volumeRatio = ((meanVolLeft / (meanVolMid || 1)) + (meanVolRight / (meanVolMid || 1))) / 2;
        const isDryBottom = volumeRatio >= 1.2;

        if (isCup && isFitted && isSymmetric && isBreakoutStage && isDryBottom) {
          const tradeDuration = 20; 
          let exitPrice = candles[t + tradeDuration].close;
          let exitReason = "Held 20 Days";
          
          const target = currentPrice * 1.10;
          const stopLoss = currentPrice * 0.95;

          for (let hold = 1; hold <= tradeDuration; hold++) {
            const nextCandle = candles[t + hold];
            if (nextCandle.close >= target) {
              exitPrice = target;
              exitReason = "Target Hit (+10%)";
              break;
            }
            if (nextCandle.close <= stopLoss) {
              exitPrice = stopLoss;
              exitReason = "Stop Loss Hit (-5%)";
              break;
            }
          }

          const returnPct = ((exitPrice - currentPrice) / currentPrice) * 100;
          const entryDate = candles[t].date;

          // 1. Store Base Strategy A (No breakout volume spike check)
          const lastTradeA = tradesA[tradesA.length - 1];
          if (!lastTradeA || lastTradeA.symbol !== ticker || (t - dates.indexOf(lastTradeA.entryDate) > 15)) {
            tradesA.push({
              symbol: ticker,
              entryDate,
              entryPrice: currentPrice,
              exitPrice,
              returnPct,
              exitReason
            });
          }

          // 2. Strategy B11 (Volume Spike >= 1.1x 20-day SMA)
          if (currentVolume >= (currentVolSMA * 1.1)) {
            const lastTrade = tradesB11[tradesB11.length - 1];
            if (!lastTrade || lastTrade.symbol !== ticker || (t - dates.indexOf(lastTrade.entryDate) > 15)) {
              tradesB11.push({
                symbol: ticker,
                entryDate,
                entryPrice: currentPrice,
                exitPrice,
                returnPct,
                exitReason
              });
            }
          }

          // 3. Strategy B12 (Volume Spike >= 1.2x 20-day SMA)
          if (currentVolume >= (currentVolSMA * 1.2)) {
            const lastTrade = tradesB12[tradesB12.length - 1];
            if (!lastTrade || lastTrade.symbol !== ticker || (t - dates.indexOf(lastTrade.entryDate) > 15)) {
              tradesB12.push({
                symbol: ticker,
                entryDate,
                entryPrice: currentPrice,
                exitPrice,
                returnPct,
                exitReason
              });
            }
          }

          // 4. Strategy B13 (Volume Spike >= 1.3x 20-day SMA)
          if (currentVolume >= (currentVolSMA * 1.3)) {
            const lastTrade = tradesB13[tradesB13.length - 1];
            if (!lastTrade || lastTrade.symbol !== ticker || (t - dates.indexOf(lastTrade.entryDate) > 15)) {
              tradesB13.push({
                symbol: ticker,
                entryDate,
                entryPrice: currentPrice,
                exitPrice,
                returnPct,
                exitReason
              });
            }
          }

          // 5. Strategy B14 (Volume Spike >= 1.4x 20-day SMA)
          if (currentVolume >= (currentVolSMA * 1.4)) {
            const lastTrade = tradesB14[tradesB14.length - 1];
            if (!lastTrade || lastTrade.symbol !== ticker || (t - dates.indexOf(lastTrade.entryDate) > 15)) {
              tradesB14.push({
                symbol: ticker,
                entryDate,
                entryPrice: currentPrice,
                exitPrice,
                returnPct,
                exitReason
              });
            }
          }

          // 6. Strategy B15 (Volume Spike >= 1.5x 20-day SMA)
          if (currentVolume >= (currentVolSMA * 1.5)) {
            const lastTrade = tradesB15[tradesB15.length - 1];
            if (!lastTrade || lastTrade.symbol !== ticker || (t - dates.indexOf(lastTrade.entryDate) > 15)) {
              tradesB15.push({
                symbol: ticker,
                entryDate,
                entryPrice: currentPrice,
                exitPrice,
                returnPct,
                exitReason
              });
            }
          }
        }
      }
    } catch (e: any) {
      console.warn(`Error scanning ticker ${ticker}: ${e.message}`);
    }
  }

  // Calculate stats
  const formatStats = (trades: Trade[], title: string) => {
    const total = trades.length;
    if (total === 0) {
      return `${title}: No trades found.`;
    }
    const wins = trades.filter(t => t.returnPct > 0).length;
    const losses = total - wins;
    const winRate = (wins / total) * 100;
    const avgReturn = trades.reduce((s, t) => s + t.returnPct, 0) / total;
    const totalROI = trades.reduce((s, t) => s + t.returnPct, 0);

    let output = `\n==========================================\n`;
    output += `🔴 STRATEGY: ${title}\n`;
    output += `==========================================\n`;
    output += `Total Trades Triggered: ${total}\n`;
    output += `Wins: ${wins} | Losses: ${losses}\n`;
    output += `Win Rate: ${winRate.toFixed(2)}%\n`;
    output += `Average Return Per Trade: ${avgReturn.toFixed(2)}%\n`;
    output += `Cumulative Return sum: ${totalROI.toFixed(2)}%\n`;
    output += `Profit / Loss distribution:\n`;
    output += ` - Target Hits (+10%): ${trades.filter(t => t.exitReason.includes("Target")).length}\n`;
    output += ` - Stop Loss Hits (-5%): ${trades.filter(t => t.exitReason.includes("Stop")).length}\n`;
    output += ` - Time Exits (20 days): ${trades.filter(t => t.exitReason.includes("Held")).length}\n`;
    output += `------------------------------------------\n`;
    output += `Sample Trades:\n`;
    trades.slice(0, 8).forEach((t, i) => {
      output += `  [${i+1}] ${t.symbol} entered ${t.entryDate} at ₹${t.entryPrice.toFixed(1)} -> exit ₹${t.exitPrice.toFixed(1)} (${t.returnPct > 0 ? "+" : ""}${t.returnPct.toFixed(1)}%) via ${t.exitReason}\n`;
    });
    return output;
  };

  const statsA = formatStats(tradesA, "BASE ROUNDING BOTTOM (No Volume Spike Check)");
  const statsB11 = formatStats(tradesB11, "STRATEGY B11 (With Breakout Volume Spike >= 1.1x VolSMA20)");
  const statsB12 = formatStats(tradesB12, "STRATEGY B12 (With Breakout Volume Spike >= 1.2x VolSMA20)");
  const statsB13 = formatStats(tradesB13, "STRATEGY B13 (With Breakout Volume Spike >= 1.3x VolSMA20)");
  const statsB14 = formatStats(tradesB14, "STRATEGY B14 (With Breakout Volume Spike >= 1.4x VolSMA20)");
  const statsB15 = formatStats(tradesB15, "STRATEGY B15 (With Breakout Volume Spike >= 1.5x VolSMA20)");

  console.log(statsA);
  console.log(statsB11);
  console.log(statsB12);
  console.log(statsB13);
  console.log(statsB14);
  console.log(statsB15);

  // Write comparison report file
  const fileContent = `ROUNDING BOTTOM LARGE-CAPS BREAKOUT VOLUME COMPARISON REPORT\n=========================================================\nGenerated on: ${new Date().toLocaleString()}\n` + 
    statsA + statsB11 + statsB12 + statsB13 + statsB14 + statsB15 + 
    `\n\n=== VERDICT ===\n` +
    `Analyzing performance of rounding bottoms on Indian large-cap assets shows the optimal balance.`;
  
  fs.writeFileSync("./rounding_bottom_volume_backtest_report.txt", fileContent);
  console.log("Report saved successfully to: ./rounding_bottom_volume_backtest_report.txt");
}

runBacktest().catch(err => {
  console.error("Backtest failed with error:", err);
});
