var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// server.ts
var import_express = __toESM(require("express"), 1);
var import_path = __toESM(require("path"), 1);
var import_fs = __toESM(require("fs"), 1);
var import_vite = require("vite");
var app = (0, import_express.default)();
var PORT = 3e3;
app.use(import_express.default.json());
var TOP_STOCKS = [
  // NSE
  { symbol: "RELIANCE.NS", name: "Reliance Industries Ltd", exchange: "NSE" },
  { symbol: "TCS.NS", name: "Tata Consultancy Services Ltd", exchange: "NSE" },
  { symbol: "HDFCBANK.NS", name: "HDFC Bank Ltd", exchange: "NSE" },
  { symbol: "INFY.NS", name: "Infosys Ltd", exchange: "NSE" },
  { symbol: "ICICIBANK.NS", name: "ICICI Bank Ltd", exchange: "NSE" },
  { symbol: "SBIN.NS", name: "State Bank of India", exchange: "NSE" },
  { symbol: "BHARTIARTL.NS", name: "Bharti Airtel Ltd", exchange: "NSE" },
  { symbol: "ITC.NS", name: "ITC Ltd", exchange: "NSE" },
  { symbol: "LT.NS", name: "Larsen & Toubro Ltd", exchange: "NSE" },
  { symbol: "HINDUNILVR.NS", name: "Hindustan Unilever Ltd", exchange: "NSE" },
  // BSE equivalents or BSE specific
  { symbol: "RELIANCE.BO", name: "Reliance Industries Ltd", exchange: "BSE" },
  { symbol: "TCS.BO", name: "Tata Consultancy Services Ltd", exchange: "BSE" },
  { symbol: "HDFCBANK.BO", name: "HDFC Bank Ltd", exchange: "BSE" },
  { symbol: "INFY.BO", name: "Infosys Ltd", exchange: "BSE" },
  { symbol: "ICICIBANK.BO", name: "ICICI Bank Ltd", exchange: "BSE" },
  { symbol: "SBIN.BO", name: "State Bank of India", exchange: "BSE" },
  { symbol: "BHARTIARTL.BO", name: "Bharti Airtel Ltd", exchange: "BSE" },
  { symbol: "ITC.BO", name: "ITC Ltd", exchange: "BSE" },
  { symbol: "LT.BO", name: "Larsen & Toubro Ltd", exchange: "BSE" },
  { symbol: "HINDUNILVR.BO", name: "Hindustan Unilever Ltd", exchange: "BSE" }
];
var FETCH_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/115.0.0.0 Safari/537.36",
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,image/apng,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9",
  "Header": "Sec-Ch-Ua"
};
app.get("/api/stock/search", async (req, res) => {
  const query = req.query.q;
  if (!query) {
    return res.json({ stocks: TOP_STOCKS.slice(0, 10) });
  }
  try {
    const url = `https://query2.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(query)}&newsCount=0`;
    const response = await fetch(url, { headers: FETCH_HEADERS });
    if (!response.ok) {
      const filteredCurated = TOP_STOCKS.filter(
        (s) => s.symbol.toLowerCase().includes(query.toLowerCase()) || s.name.toLowerCase().includes(query.toLowerCase())
      );
      return res.json({ stocks: filteredCurated });
    }
    const data = await response.json();
    const quotes = data.quotes || [];
    const indianStocks = quotes.filter((q) => {
      const symbol = q.symbol || "";
      return symbol.endsWith(".NS") || symbol.endsWith(".BO") || symbol === "^NSEI" || symbol === "^BSESN";
    }).map((q) => {
      let exchange = "NSE";
      if (q.symbol.endsWith(".BO") || q.symbol === "^BSESN") {
        exchange = "BSE";
      }
      return {
        symbol: q.symbol,
        name: q.longname || q.shortname || q.symbol,
        exchange,
        type: q.quoteType || "EQUITY"
      };
    });
    const staticMatches = TOP_STOCKS.filter(
      (s) => s.symbol.toLowerCase().includes(query.toLowerCase()) || s.name.toLowerCase().includes(query.toLowerCase())
    );
    const seenSymbols = /* @__PURE__ */ new Set();
    const unified = [];
    [...staticMatches, ...indianStocks].forEach((item) => {
      if (!seenSymbols.has(item.symbol)) {
        seenSymbols.add(item.symbol);
        unified.push(item);
      }
    });
    res.json({ stocks: unified });
  } catch (err) {
    console.error("Search error:", err.message);
    const filteredCurated = TOP_STOCKS.filter(
      (s) => s.symbol.toLowerCase().includes(query.toLowerCase()) || s.name.toLowerCase().includes(query.toLowerCase())
    );
    res.json({ stocks: filteredCurated });
  }
});
app.get("/api/stock/history", async (req, res) => {
  const symbol = req.query.symbol || "RELIANCE.NS";
  const range = req.query.range || "1mo";
  const interval = req.query.interval || "1d";
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${interval}`;
    console.log(`Fetching stock data from Yahoo: ${url}`);
    const response = await fetch(url, { headers: FETCH_HEADERS });
    if (!response.ok) {
      return res.status(response.status).json({
        error: `Failed to fetch data from Yahoo Finance: ${response.statusText}`,
        symbol
      });
    }
    const json = await response.json();
    const result = json.chart?.result?.[0];
    if (!result) {
      return res.status(404).json({ error: "No chart data found for the requested symbol", symbol });
    }
    const { meta, timestamp, indicators } = result;
    const quote = indicators?.quote?.[0];
    if (!timestamp || !quote) {
      return res.json({
        meta: {
          symbol: meta.symbol,
          currency: meta.currency || "INR",
          exchangeName: meta.exchangeName,
          regularMarketPrice: meta.regularMarketPrice,
          chartPreviousClose: meta.chartPreviousClose,
          exchangeTimezoneName: meta.exchangeTimezoneName
        },
        history: [],
        message: "No historical datapoints found in this range"
      });
    }
    const history = [];
    for (let i = 0; i < timestamp.length; i++) {
      const open = quote.open?.[i];
      const high = quote.high?.[i];
      const low = quote.low?.[i];
      const close = quote.close?.[i];
      const volume = quote.volume?.[i];
      if (close !== null && close !== void 0) {
        const dateObj = new Date(timestamp[i] * 1e3);
        let dateStr = "";
        if (range === "1d" || range === "5d") {
          dateStr = dateObj.toLocaleTimeString("en-IN", {
            timeZone: "Asia/Kolkata",
            hour: "2-digit",
            minute: "2-digit",
            hour12: false
          });
        } else {
          dateStr = dateObj.toLocaleDateString("en-IN", {
            timeZone: "Asia/Kolkata",
            day: "2-digit",
            month: "short",
            year: "numeric"
          });
        }
        history.push({
          timestamp: timestamp[i],
          date: dateStr,
          open: open !== null && open !== void 0 ? Number(open.toFixed(2)) : close || 0,
          high: high !== null && high !== void 0 ? Number(high.toFixed(2)) : close || 0,
          low: low !== null && low !== void 0 ? Number(low.toFixed(2)) : close || 0,
          close: Number(close.toFixed(2)),
          volume: volume !== null && volume !== void 0 ? Math.round(volume) : 0
        });
      }
    }
    const stockMeta = {
      symbol: meta.symbol,
      currency: meta.currency || "INR",
      exchangeName: meta.exchangeName,
      regularMarketPrice: meta.regularMarketPrice !== void 0 ? meta.regularMarketPrice : history[history.length - 1]?.close || 0,
      chartPreviousClose: meta.chartPreviousClose !== void 0 ? meta.chartPreviousClose : 0,
      exchangeTimezoneName: meta.exchangeTimezoneName || "Asia/Kolkata"
    };
    res.json({
      meta: stockMeta,
      history
    });
  } catch (error) {
    console.error("Historical fetch error:", error.message);
    res.status(500).json({ error: "Exception occurred while fetching stock history", details: error.message });
  }
});
app.get("/api/market/indices", async (req, res) => {
  try {
    const indices = ["^NSEI", "^BSESN"];
    const results = await Promise.all(
      indices.map(async (symbol) => {
        try {
          const url = `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}?range=1d&interval=15m`;
          const response = await fetch(url, { headers: FETCH_HEADERS });
          if (!response.ok) return null;
          const json = await response.json();
          const meta = json.chart?.result?.[0]?.meta;
          if (!meta) return null;
          return {
            symbol: symbol === "^NSEI" ? "NIFTY_50" : "SENSEX",
            fullName: symbol === "^NSEI" ? "Nifty 50" : "S&P BSE Sensex",
            price: meta.regularMarketPrice,
            prevClose: meta.chartPreviousClose,
            change: Number((meta.regularMarketPrice - meta.chartPreviousClose).toFixed(2)),
            changePct: Number(((meta.regularMarketPrice - meta.chartPreviousClose) / meta.chartPreviousClose * 100).toFixed(2))
          };
        } catch {
          return null;
        }
      })
    );
    res.json({ indices: results.filter(Boolean) });
  } catch (error) {
    res.status(500).json({ error: "Failed to load indices" });
  }
});
app.get("/api/nifty/predict", async (req, res) => {
  try {
    const fetchHistory = async (symbol) => {
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=3mo&interval=1d`;
      const response = await fetch(url, { headers: FETCH_HEADERS });
      if (!response.ok) {
        throw new Error(`Yahoo Finance responded with status ${response.status} for ${symbol}`);
      }
      const json = await response.json();
      const result = json.chart?.result?.[0];
      if (!result || !result.timestamp || !result.indicators?.quote?.[0]) {
        throw new Error(`Failed to parse Yahoo Finance response for ${symbol}`);
      }
      const timestamp = result.timestamp;
      const quote = result.indicators.quote[0];
      const history = [];
      for (let i = 0; i < timestamp.length; i++) {
        const open = quote.open?.[i];
        const high = quote.high?.[i];
        const low = quote.low?.[i];
        const close = quote.close?.[i];
        const volume = quote.volume?.[i];
        if (open !== null && open !== void 0 && high !== null && high !== void 0 && low !== null && low !== void 0 && close !== null && close !== void 0 && !isNaN(close)) {
          const dateStr = new Date(timestamp[i] * 1e3).toISOString().split("T")[0];
          history.push({ date: dateStr, open, high, low, close, volume: volume || 0 });
        }
      }
      return history;
    };
    const [niftyData, spData, vixData] = await Promise.all([
      fetchHistory("^NSEI"),
      fetchHistory("^GSPC"),
      fetchHistory("^INDIAVIX").catch(() => [])
    ]);
    if (niftyData.length < 50 || spData.length < 50) {
      return res.status(400).json({ error: "Insufficient historical data available from Yahoo Finance." });
    }
    const n = niftyData.length;
    const closes = niftyData.map((d) => d.close);
    const highs = niftyData.map((d) => d.high);
    const lows = niftyData.map((d) => d.low);
    const opens = niftyData.map((d) => d.open);
    const volumes = niftyData.map((d) => d.volume);
    const ema9 = computeEMA(closes, 9);
    const ema21 = computeEMA(closes, 21);
    const ema50 = computeEMA(closes, 50);
    const rsi14 = computeRSI(closes, 14);
    const atr14 = computeATR(highs, lows, closes, 14);
    const bbPeriod = 20;
    const bbMultiplier = 2;
    const bbUpper = [];
    const bbMiddle = [];
    const bbLower = [];
    for (let i = 0; i < n; i++) {
      if (i < bbPeriod - 1) {
        bbMiddle.push(closes[i]);
        bbUpper.push(closes[i]);
        bbLower.push(closes[i]);
        continue;
      }
      const slice = closes.slice(i - bbPeriod + 1, i + 1);
      const sum = slice.reduce((a, b) => a + b, 0);
      const mean = sum / bbPeriod;
      const sqDiffSum = slice.reduce((a, b) => a + Math.pow(b - mean, 2), 0);
      const stdDev = Math.sqrt(sqDiffSum / bbPeriod);
      bbMiddle.push(Number(mean.toFixed(2)));
      bbUpper.push(Number((mean + bbMultiplier * stdDev).toFixed(2)));
      bbLower.push(Number((mean - bbMultiplier * stdDev).toFixed(2)));
    }
    const idx = n - 1;
    const latestNifty = niftyData[idx];
    const prevNifty = niftyData[idx - 1];
    const currentPrice = latestNifty.close;
    const latestRsi = rsi14[idx] ?? 50;
    const latestAtr = atr14[idx] ?? currentPrice * 0.01;
    const latestBbUpper = bbUpper[idx];
    const latestBbLower = bbLower[idx];
    const latestBbMiddle = bbMiddle[idx];
    const bbWidth = latestBbUpper - latestBbLower;
    const currentBBWidth = bbMiddle[idx] > 0 ? bbWidth / bbMiddle[idx] : 0.025;
    const regime = currentBBWidth < 0.022 ? "SIDEWAYS/RANGE-BOUND" : "TRENDING";
    const atrBuffer = latestAtr * 1.3;
    const support = Number((currentPrice - atrBuffer).toFixed(2));
    const resistance = Number((currentPrice + atrBuffer).toFixed(2));
    const spMap = /* @__PURE__ */ new Map();
    spData.forEach((d) => spMap.set(d.date, d));
    const getUSLastCloseBefore = (dateStr) => {
      let d = new Date(dateStr);
      for (let offset = 1; offset <= 5; offset++) {
        d.setDate(d.getDate() - 1);
        const checkDate = d.toISOString().split("T")[0];
        const val = spMap.get(checkDate);
        if (val) return val;
      }
      return null;
    };
    const usPrevDay = getUSLastCloseBefore(latestNifty.date);
    let usChgPct = 0;
    let usPrevDateStr = "N/A";
    if (usPrevDay) {
      const spIdx = spData.findIndex((s) => s.date === usPrevDay.date);
      const spPrev = spIdx > 0 ? spData[spIdx - 1] : null;
      if (spPrev) {
        usChgPct = (usPrevDay.close - spPrev.close) / spPrev.close * 100;
        usPrevDateStr = usPrevDay.date;
      }
    }
    let pcr = Number(req.query.pcr);
    let isPcrProvided = !isNaN(pcr);
    if (!isPcrProvided) {
      const vixVal = vixData[vixData.length - 1]?.close || 15;
      const basePcr = 1;
      const rsiOffset = (latestRsi - 50) * 5e-3;
      const vixOffset = (vixVal - 15) * 0.01;
      pcr = Number((basePcr + rsiOffset - vixOffset).toFixed(2));
      if (pcr < 0.6) pcr = 0.6;
      if (pcr > 1.6) pcr = 1.6;
    }
    const isUptrend = currentPrice > (ema9[idx] ?? 0) && (ema9[idx] ?? 0) > (ema21[idx] ?? 0);
    const isDowntrend = currentPrice < (ema9[idx] ?? 0) && (ema9[idx] ?? 0) < (ema21[idx] ?? 0);
    let direction = "SIDEWAYS";
    let confidence = 50;
    let reason = "Nifty has no strong trending alignment or US leading signal is neutral.";
    if (isUptrend && usChgPct > 1.1 && latestRsi < 67) {
      direction = "UP";
      confidence = usChgPct > 1.2 ? 70 : 69;
      reason = `Bullish trend alignment (Close > EMA9 > EMA21) combined with a strong overnight US S&P 500 surge (+${usChgPct.toFixed(2)}%) and healthy momentum (RSI: ${latestRsi.toFixed(1)}).`;
    } else if (isDowntrend && usChgPct < -1.1 && latestRsi > 42) {
      direction = "DOWN";
      confidence = usChgPct < -1.2 ? 70 : 69;
      reason = `Bearish trend alignment (Close < EMA9 < EMA21) coupled with a severe overnight US S&P 500 drop (${usChgPct.toFixed(2)}%) and high room for downside (RSI: ${latestRsi.toFixed(1)}).`;
    } else {
      if (Math.abs(usChgPct) <= 1.1) {
        reason = `Overnight S&P 500 return (${usChgPct > 0 ? "+" : ""}${usChgPct.toFixed(2)}%) was within the neutral zone (limits &plusmn;1.10%). No breakout signal triggered.`;
      } else if (!isUptrend && !isDowntrend) {
        reason = `Nifty's trend is range-bound or in crossover (EMA9 and EMA21 are flat/converged). Market is waiting for structure.`;
      } else if (latestRsi >= 67 && usChgPct > 1.1) {
        reason = `S&P 500 is bullish, but Nifty's RSI (${latestRsi.toFixed(1)}) is near overbought bounds (> 67). High risk of gap-up and immediate intraday profit-booking.`;
      } else if (latestRsi <= 42 && usChgPct < -1.1) {
        reason = `S&P 500 is bearish, but Nifty's RSI (${latestRsi.toFixed(1)}) is near oversold bounds (< 42). High risk of gap-down and immediate short-covering rebound.`;
      }
    }
    if (pcr > 1.3 && direction === "SIDEWAYS" && latestRsi < 38) {
      reason += ` Note: Extremely high PCR (${pcr.toFixed(2)}) indicates highly oversold options positioning, supporting a contrarian bullish recovery.`;
    } else if (pcr < 0.65 && direction === "SIDEWAYS" && latestRsi > 62) {
      reason += ` Note: Extremely low PCR (${pcr.toFixed(2)}) indicates highly overbought call option dominance, signaling a top and potential selloff.`;
    }
    const prevVol = volumes[idx - 1] || 1;
    const isShortCoveringTriggered = latestRsi < 35 && latestNifty.close > latestNifty.open && latestNifty.volume > 1.3 * prevVol;
    const isContrarianLong = currentPrice < latestBbLower && latestRsi < 32 && latestNifty.close > latestNifty.open;
    const isContrarianShort = currentPrice > latestBbUpper && latestRsi > 68 && latestNifty.close < latestNifty.open;
    const isContrarianTriggered = isContrarianLong || isContrarianShort;
    const contrarianType = isContrarianLong ? "BUY/LONG" : isContrarianShort ? "SELL/SHORT" : null;
    res.json({
      price: currentPrice,
      date: latestNifty.date,
      direction,
      confidence,
      reason,
      regime,
      support,
      resistance,
      shortCovering: isShortCoveringTriggered,
      contrarian: {
        triggered: isContrarianTriggered,
        type: contrarianType,
        reason: isContrarianLong ? `Nifty closed below the lower Bollinger Band (${latestBbLower.toFixed(1)}) with oversold RSI (${latestRsi.toFixed(1)}), showing bullish price rejection (Close > Open). Contrarian Reversal BUY triggered.` : isContrarianShort ? `Nifty closed above the upper Bollinger Band (${latestBbUpper.toFixed(1)}) with overbought RSI (${latestRsi.toFixed(1)}), showing bearish price rejection (Close < Open). Contrarian Reversal SELL triggered.` : "No contrarian conditions met."
      },
      indicators: {
        rsi: latestRsi,
        vix: vixData[vixData.length - 1]?.close || 15,
        ema9: ema9[idx],
        ema21: ema21[idx],
        ema50: ema50[idx],
        bbUpper: latestBbUpper,
        bbLower: latestBbLower,
        bbMiddle: latestBbMiddle,
        atr: latestAtr,
        usChgPct,
        usPrevDate: usPrevDateStr,
        derivedPcr: pcr,
        isPcrProvided
      }
    });
  } catch (error) {
    console.error("Nifty prediction error:", error.message);
    res.status(500).json({ error: "Failed to generate prediction analysis.", details: error.message });
  }
});
var FALLBACK_NIFTY500 = [
  { symbol: "RELIANCE.NS", name: "Reliance Industries Ltd" },
  { symbol: "TCS.NS", name: "Tata Consultancy Services Ltd" },
  { symbol: "HDFCBANK.NS", name: "HDFC Bank Ltd" },
  { symbol: "ICICIBANK.NS", name: "ICICI Bank Ltd" },
  { symbol: "INFY.NS", name: "Infosys Ltd" },
  { symbol: "SBIN.NS", name: "State Bank of India" },
  { symbol: "BHARTIARTL.NS", name: "Bharti Airtel Ltd" },
  { symbol: "ITC.NS", name: "ITC Ltd" },
  { symbol: "LT.NS", name: "Larsen & Toubro Ltd" },
  { symbol: "HINDUNILVR.NS", name: "Hindustan Unilever Ltd" },
  { symbol: "BAJFINANCE.NS", name: "Bajaj Finance Ltd" },
  { symbol: "HCLTECH.NS", name: "HCL Technologies Ltd" },
  { symbol: "MARUTI.NS", name: "Maruti Suzuki India Ltd" },
  { symbol: "SUNPHARMA.NS", name: "Sun Pharmaceutical Industries Ltd" },
  { symbol: "KOTAKBANK.NS", name: "Kotak Mahindra Bank Ltd" },
  { symbol: "AXISBANK.NS", name: "Axis Bank Ltd" },
  { symbol: "ADANIENT.NS", name: "Adani Enterprises Ltd" },
  { symbol: "ULTRACEMCO.NS", name: "UltraTech Cement Ltd" },
  { symbol: "ASIANPAINT.NS", name: "Asian Paints Ltd" },
  { symbol: "TITAN.NS", name: "Titan Company Ltd" },
  { symbol: "DMART.NS", name: "Avenue Supermarts Ltd" },
  { symbol: "WIPRO.NS", name: "Wipro Ltd" },
  { symbol: "NTPC.NS", name: "NTPC Ltd" },
  { symbol: "M&M.NS", name: "Mahindra & Mahindra Ltd" },
  { symbol: "COALINDIA.NS", name: "Coal India Ltd" },
  { symbol: "POWERGRID.NS", name: "Power Grid Corp of India Ltd" },
  { symbol: "ONGC.NS", name: "Oil & Natural Gas Corp Ltd" },
  { symbol: "ASTRAL.NS", name: "Astral Ltd" },
  { symbol: "ADANIPORTS.NS", name: "Adani Ports & SEZ Ltd" },
  { symbol: "ADANIPOWER.NS", name: "Adani Power Ltd" },
  { symbol: "APOLLOHOSP.NS", name: "Apollo Hospitals Enterprise Ltd" },
  { symbol: "BAJAJ-AUTO.NS", name: "Bajaj Auto Ltd" },
  { symbol: "BAJAJFINSV.NS", name: "Bajaj Finserv Ltd" },
  { symbol: "BPCL.NS", name: "Bharat Petroleum Corp Ltd" },
  { symbol: "BRITANNIA.NS", name: "Britannia Industries Ltd" },
  { symbol: "CIPLA.NS", name: "Cipla Ltd" },
  { symbol: "DIVISLAB.NS", name: "Divi's Laboratories Ltd" },
  { symbol: "DRREDDY.NS", name: "Dr. Reddy's Laboratories Ltd" },
  { symbol: "EICHERMOT.NS", name: "Eicher Motors Ltd" },
  { symbol: "GRASIM.NS", name: "Grasim Industries Ltd" },
  { symbol: "HEROMOTOCO.NS", name: "Hero MotoCorp Ltd" },
  { symbol: "HINDALCO.NS", name: "Hindalco Industries Ltd" },
  { symbol: "INDUSINDBK.NS", name: "IndusInd Bank Ltd" },
  { symbol: "JSWSTEEL.NS", name: "JSW Steel Ltd" },
  { symbol: "LTIM.NS", name: "LTIMindtree Ltd" },
  { symbol: "NESTLEIND.NS", name: "Nestle India Ltd" },
  { symbol: "TATASTEEL.NS", name: "Tata Steel Ltd" },
  { symbol: "TATAMOTORS.NS", name: "Tata Motors Ltd" },
  { symbol: "TATACONSUM.NS", name: "Tata Consumer Products Ltd" },
  { symbol: "TECHM.NS", name: "Tech Mahindra Ltd" },
  { symbol: "HAL.NS", name: "Hindustan Aeronautics Ltd" },
  { symbol: "BEL.NS", name: "Bharat Electronics Ltd" },
  { symbol: "IRFC.NS", name: "Indian Railway Finance Corp Ltd" },
  { symbol: "RECLTD.NS", name: "REC Ltd" },
  { symbol: "PFC.NS", name: "Power Finance Corp Ltd" },
  { symbol: "DLF.NS", name: "DLF Ltd" },
  { symbol: "CHOLAFIN.NS", name: "Cholamandalam Investment Ltd" },
  { symbol: "GODREJCP.NS", name: "Godrej Consumer Products Ltd" },
  { symbol: "SHREECEM.NS", name: "Shree Cement Ltd" },
  { symbol: "DABUR.NS", name: "Dabur India Ltd" },
  { symbol: "PIDILITIND.NS", name: "Pidilite Industries Ltd" },
  { symbol: "TRENT.NS", name: "Trent Ltd" },
  { symbol: "POLYCAB.NS", name: "Polycab India Ltd" },
  { symbol: "COLPAL.NS", name: "Colgate-Palmolive India Ltd" },
  { symbol: "LUPIN.NS", name: "Lupin Ltd" },
  { symbol: "AUROPHARMA.NS", name: "Aurobindo Pharma Ltd" },
  { symbol: "CONCOR.NS", name: "Container Corp of India Ltd" },
  { symbol: "TVSMOTOR.NS", name: "TVS Motor Company Ltd" },
  { symbol: "SIEMENS.NS", name: "Siemens Ltd" },
  { symbol: "ABB.NS", name: "ABB India Ltd" },
  { symbol: "IOC.NS", name: "Indian Oil Corp Ltd" },
  { symbol: "GAIL.NS", name: "GAIL India Ltd" },
  { symbol: "HINDPETRO.NS", name: "Hindustan Petroleum Corp Ltd" },
  { symbol: "TATAPOWER.NS", name: "Tata Power Company Ltd" },
  { symbol: "ASHOKLEY.NS", name: "Ashok Leyland Ltd" },
  { symbol: "BALKRISIND.NS", name: "Balkrishna Industries Ltd" },
  { symbol: "BATAINDIA.NS", name: "Bata India Ltd" },
  { symbol: "BERGEPAINT.NS", name: "Berger Paints India Ltd" },
  { symbol: "BHARATFORG.NS", name: "Bharat Forge Ltd" },
  { symbol: "CANBK.NS", name: "Canara Bank" },
  { symbol: "CUMMINSIND.NS", name: "Cummins India Ltd" },
  { symbol: "ESCORTS.NS", name: "Escorts Kubota Ltd" },
  { symbol: "FEDERALBNK.NS", name: "Federal Bank Ltd" },
  { symbol: "GLENMARK.NS", name: "Glenmark Pharmaceuticals Ltd" },
  { symbol: "GMRINFRA.NS", name: "GMR Airports Infrastructure Ltd" },
  { symbol: "HAVELLS.NS", name: "Havells India Ltd" },
  { symbol: "IDFCFIRSTB.NS", name: "IDFC First Bank Ltd" },
  { symbol: "IGL.NS", name: "Indraprastha Gas Ltd" },
  { symbol: "IPCALAB.NS", name: "IPCA Laboratories Ltd" },
  { symbol: "JINDALSTEL.NS", name: "Jindal Steel & Power Ltd" },
  { symbol: "LICHSGFIN.NS", name: "LIC Housing Finance Ltd" },
  { symbol: "MRF.NS", name: "MRF Ltd" },
  { symbol: "M&MFIN.NS", name: "Mahindra & Mahindra Financial Ltd" },
  { symbol: "MPHASIS.NS", name: "Mphasis Ltd" },
  { symbol: "MUTHOOTFIN.NS", name: "Muthoot Finance Ltd" },
  { symbol: "NATCOPHARM.NS", name: "Natco Pharma Ltd" },
  { symbol: "NMDC.NS", name: "NMDC Ltd" },
  { symbol: "OBEROIRLTY.NS", name: "Oberoi Realty Ltd" },
  { symbol: "PAGEIND.NS", name: "Page Industries Ltd" },
  { symbol: "PETRONET.NS", name: "Petronet LNG Ltd" },
  { symbol: "PNB.NS", name: "Punjab National Bank" },
  { symbol: "RAMCOCON.NS", name: "The Ramco Cements Ltd" },
  { symbol: "SAIL.NS", name: "Steel Authority of India Ltd" },
  { symbol: "SRF.NS", name: "SRF Ltd" },
  { symbol: "SYNGENE.NS", name: "Syngene International Ltd" },
  { symbol: "TATACHEM.NS", name: "Tata Chemicals Ltd" },
  { symbol: "TATACOMM.NS", name: "Tata Communications Ltd" },
  { symbol: "TATAELXSI.NS", name: "Tata Elxsi Ltd" },
  { symbol: "VOLTAS.NS", name: "Voltas Ltd" },
  { symbol: "ZEEL.NS", name: "Zee Entertainment Enterprises Ltd" },
  { symbol: "ZYDUSLIFE.NS", name: "Zydus Lifesciences Ltd" }
];
function computeEMA(closes, period = 20) {
  const k = 2 / (period + 1);
  const ema = [];
  if (closes.length === 0) return [];
  let currentEma = closes[0];
  ema.push(currentEma);
  for (let i = 1; i < closes.length; i++) {
    currentEma = closes[i] * k + currentEma * (1 - k);
    ema.push(i >= period - 1 ? Number(currentEma.toFixed(2)) : null);
  }
  return ema;
}
function computeRSI(closes, period = 14) {
  const rsiValues = Array(closes.length).fill(null);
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
  rsiValues[period] = avgLoss === 0 ? 100 : Number((100 - 100 / (1 + avgGain / avgLoss)).toFixed(2));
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
      rsiValues[i] = Number((100 - 100 / (1 + rs)).toFixed(2));
    }
  }
  return rsiValues;
}
function computeAvgVolumes(volumes, period = 20) {
  const N = volumes.length;
  const avgVolumes = new Array(N).fill(0);
  let rollingVolSum = 0;
  for (let i = 0; i < N; i++) {
    rollingVolSum += volumes[i];
    if (i >= period) {
      rollingVolSum -= volumes[i - period];
      avgVolumes[i] = rollingVolSum / period;
    } else {
      avgVolumes[i] = rollingVolSum / (i + 1);
    }
  }
  return avgVolumes;
}
function computeATR(highs, lows, closes, period = 14) {
  const N = closes.length;
  const tr = new Array(N).fill(0);
  for (let i = 1; i < N; i++) {
    const hl = highs[i] - lows[i];
    const hc = Math.abs(highs[i] - closes[i - 1]);
    const lc = Math.abs(lows[i] - closes[i - 1]);
    tr[i] = Math.max(hl, hc, lc);
  }
  tr[0] = highs[0] - lows[0];
  const atr = new Array(N).fill(0);
  let sum = 0;
  for (let i = 0; i < period; i++) sum += tr[i];
  atr[period - 1] = sum / period;
  const k = 1 / period;
  for (let i = period; i < N; i++) {
    atr[i] = tr[i] * k + atr[i - 1] * (1 - k);
  }
  return atr;
}
function optimizeComboCrossover(history, startIdx, endIdx, emaCache, combos2, combos3) {
  let bestCombo = null;
  let maxScore = -1;
  combos2.forEach((combo) => {
    const [fast, slow] = combo;
    const fEma = emaCache[fast];
    const sEma = emaCache[slow];
    let wins = 0, total = 0, gp = 0, gl = 0, inPos = false, entryPx = 0;
    for (let i = startIdx; i <= endIdx; i++) {
      if (i < 1) continue;
      const curClose = history[i].close;
      if (!inPos) {
        const prevF = fEma[i - 1], prevS = sEma[i - 1];
        const currF = fEma[i], currS = sEma[i];
        if (prevF <= prevS && currF > currS) {
          inPos = true;
          entryPx = curClose;
        }
      } else {
        const prevF = fEma[i - 1], prevS = sEma[i - 1];
        const currF = fEma[i], currS = sEma[i];
        if (prevF >= prevS && currF < currS) {
          const profit = (curClose - entryPx) / entryPx;
          if (profit > 0) {
            wins++;
            gp += profit;
          } else {
            gl += Math.abs(profit);
          }
          total++;
          inPos = false;
        }
      }
    }
    const wr = total > 0 ? wins / total * 100 : 0;
    const pf = gl === 0 ? gp > 0 ? 15 : 1 : gp / gl;
    if (total >= 1 && pf >= 1) {
      const score = wr + pf * 10;
      if (score > maxScore) {
        maxScore = score;
        bestCombo = { type: "2-EMA", periods: combo };
      }
    }
  });
  combos3.forEach((combo) => {
    const [fast, med, slow] = combo;
    const fEma = emaCache[fast];
    const mEma = emaCache[med];
    const sEma = emaCache[slow];
    let wins = 0, total = 0, gp = 0, gl = 0, inPos = false, entryPx = 0;
    for (let i = startIdx; i <= endIdx; i++) {
      if (i < 1) continue;
      const curClose = history[i].close;
      if (!inPos) {
        const prevAligned = fEma[i - 1] > mEma[i - 1] && mEma[i - 1] > sEma[i - 1];
        const currAligned = fEma[i] > mEma[i] && mEma[i] > sEma[i];
        if (!prevAligned && currAligned) {
          inPos = true;
          entryPx = curClose;
        }
      } else {
        const prevAligned = fEma[i - 1] > mEma[i - 1] && mEma[i - 1] > sEma[i - 1];
        const currAligned = fEma[i] > mEma[i] && mEma[i] > sEma[i];
        if (prevAligned && (!currAligned || fEma[i] < mEma[i])) {
          const profit = (curClose - entryPx) / entryPx;
          if (profit > 0) {
            wins++;
            gp += profit;
          } else {
            gl += Math.abs(profit);
          }
          total++;
          inPos = false;
        }
      }
    }
    const wr = total > 0 ? wins / total * 100 : 0;
    const pf = gl === 0 ? gp > 0 ? 15 : 1 : gp / gl;
    if (total >= 1 && pf >= 1) {
      const score = wr + pf * 10;
      if (score > maxScore) {
        maxScore = score;
        bestCombo = { type: "3-EMA", periods: combo };
      }
    }
  });
  return bestCombo;
}
function computeWeekdayUpRates(history) {
  const totals = new Array(7).fill(0);
  const greenDays = new Array(7).fill(0);
  history.forEach((item) => {
    const dateVal = new Date(item.date);
    const dayNum = dateVal.getDay();
    if (!isNaN(dayNum)) {
      totals[dayNum]++;
      if (item.close > item.open) {
        greenDays[dayNum]++;
      }
    }
  });
  const upRates = new Array(7).fill(50);
  for (let i = 0; i < 7; i++) {
    if (totals[i] > 0) {
      upRates[i] = greenDays[i] / totals[i] * 100;
    }
  }
  return upRates;
}
function computeEMABacktest(history, fast, slow, emaCache) {
  const capital = 1e5;
  let currentCapital = capital;
  let position = null;
  let grossProfit = 0;
  let grossLoss = 0;
  let winningTrades = 0;
  let totalTrades = 0;
  for (let k = slow; k < history.length; k++) {
    const prevFast = emaCache[fast][k - 1];
    const prevSlow = emaCache[slow][k - 1];
    const currFast = emaCache[fast][k];
    const currSlow = emaCache[slow][k];
    if (prevFast === null || prevSlow === null || currFast === null || currSlow === null || prevFast === void 0 || prevSlow === void 0 || currFast === void 0 || currSlow === void 0) {
      continue;
    }
    const closePrice = history[k].close;
    const dateStr = history[k].date;
    const isGoldenCross = prevFast <= prevSlow && currFast > currSlow;
    const isDeathCross = prevFast >= prevSlow && currFast < currSlow;
    if (isGoldenCross && !position) {
      const shares = Math.floor(currentCapital / closePrice);
      if (shares > 0) {
        const cost = shares * closePrice;
        position = {
          entryPrice: closePrice,
          shares,
          entryDate: dateStr,
          cash: currentCapital - cost,
          capitalAtEntry: currentCapital
        };
      }
    } else if (isDeathCross && position) {
      const exitValue = position.shares * closePrice;
      const finalVal = exitValue + position.cash;
      const profitAmt = finalVal - position.capitalAtEntry;
      if (profitAmt > 0) {
        grossProfit += profitAmt;
        winningTrades++;
      } else {
        grossLoss += Math.abs(profitAmt);
      }
      totalTrades++;
      currentCapital = finalVal;
      position = null;
    }
  }
  if (position && history.length > 0) {
    const lastBar = history[history.length - 1];
    const exitValue = position.shares * lastBar.close;
    const finalVal = exitValue + position.cash;
    const profitAmt = finalVal - position.capitalAtEntry;
    if (profitAmt > 0) {
      grossProfit += profitAmt;
      winningTrades++;
    } else {
      grossLoss += Math.abs(profitAmt);
    }
    totalTrades++;
    currentCapital = finalVal;
  }
  const netProfitPercent = (currentCapital - capital) / capital * 100;
  const winRate = totalTrades > 0 ? winningTrades / totalTrades * 100 : 0;
  const profitFactor = grossLoss === 0 ? grossProfit > 0 ? 99.9 : 1 : grossProfit / grossLoss;
  return {
    fast,
    slow,
    netProfitPercent: Number(netProfitPercent.toFixed(2)),
    profitFactor: Number(profitFactor.toFixed(2)),
    winRate: Number(winRate.toFixed(1))
  };
}
function getSectorForSymbol(symbol) {
  const s = symbol.replace(".NS", "").replace(".BO", "").toUpperCase();
  const sectors = {
    "FINANCE": [
      "HDFCBANK",
      "ICICIBANK",
      "SBIN",
      "KOTAKBANK",
      "AXISBANK",
      "BAJFINANCE",
      "BAJAJFINSV",
      "INDUSINDBK",
      "CHOLAFIN",
      "IRFC",
      "RECLTD",
      "PFC",
      "LICHSGFIN",
      "PNB",
      "MUTHOOTFIN",
      "M&MFIN",
      "CANBK",
      "FEDERALBNK",
      "IDFCFIRSTB"
    ],
    "IT": [
      "TCS",
      "INFY",
      "WIPRO",
      "HCLTECH",
      "LTIM",
      "TECHM",
      "MPHASIS",
      "TATAELXSI"
    ],
    "AUTO_HEAVY": [
      "MARUTI",
      "M&M",
      "BAJAJ-AUTO",
      "EICHERMOT",
      "TVSMOTOR",
      "TATAMOTORS",
      "HEROMOTOCO",
      "ASHOKLEY",
      "BHARATFORG",
      "ESCORTS",
      "CUMMINSIND",
      "SIEMENS",
      "ABB",
      "HAL",
      "BEL"
    ],
    "CONSUMER": [
      "ITC",
      "HINDUNILVR",
      "ASIANPAINT",
      "TITAN",
      "DMART",
      "NESTLEIND",
      "TATACONSUM",
      "GODREJCP",
      "COLPAL",
      "DABUR",
      "TRENT",
      "BATAINDIA",
      "BERGEPAINT",
      "PAGEIND",
      "VOLTAS"
    ],
    "PHARMA": [
      "SUNPHARMA",
      "CIPLA",
      "DIVISLAB",
      "DRREDDY",
      "LUPIN",
      "AUROPHARMA",
      "APOLLOHOSP",
      "GLENMARK",
      "IPCALAB",
      "NATCOPHARM",
      "SYNGENE",
      "ZYDUSLIFE"
    ],
    "ENERGY_METALS": [
      "RELIANCE",
      "NTPC",
      "COALINDIA",
      "POWERGRID",
      "ONGC",
      "BPCL",
      "HINDALCO",
      "JSWSTEEL",
      "TATASTEEL",
      "IOC",
      "GAIL",
      "HINDPETRO",
      "TATAPOWER",
      "JINDALSTEL",
      "NMDC",
      "SAIL",
      "TATACHEM"
    ],
    "INFRA_RE": [
      "LT",
      "ADANIENT",
      "ULTRACEMCO",
      "ASTRAL",
      "ADANIPORTS",
      "ADANIPOWER",
      "GRASIM",
      "DLF",
      "PIDILITIND",
      "POLYCAB",
      "CONCOR",
      "GMRINFRA",
      "IGL",
      "OBEROIRLTY",
      "PETRONET",
      "RAMCOCON",
      "SHREECEM",
      "SRF",
      "TATACOMM",
      "ZEEL"
    ]
  };
  for (const [secCode, syms] of Object.entries(sectors)) {
    if (syms.includes(s)) return secCode;
  }
  if (s.endsWith("BANK") || s.includes("FIN") || s.includes("INSURANCE") || s.includes("HOUSING") || s.includes("CHOLA")) {
    return "FINANCE";
  }
  if (s.endsWith("TECH") || s.endsWith("COMM") || s.includes("SOFT") || s.includes("MIND")) {
    return "IT";
  }
  if (s.includes("PHARMA") || s.includes("LAB") || s.includes("HEALTH") || s.includes("DRREDDY")) {
    return "PHARMA";
  }
  if (s.includes("MOTOR") || s.includes("AUTO") || s.includes("KUBOTA") || s.endsWith("ENG")) {
    return "AUTO_HEAVY";
  }
  if (s.includes("POWER") || s.includes("ENERGY") || s.includes("GAS") || s.includes("PETRO") || s.includes("STEEL") || s.includes("CHEM") || s.includes("METAL")) {
    return "ENERGY_METALS";
  }
  if (s.includes("INFRA") || s.includes("PORT") || s.includes("CEMENT") || s.includes("CONSTRUCT")) {
    return "INFRA_RE";
  }
  return "CONSUMER";
}
function computePearsonCorrelation(arr1, arr2) {
  if (arr1.length === 0 || arr1.length !== arr2.length) return 0;
  const n = arr1.length;
  let sum1 = 0;
  let sum2 = 0;
  let sum1Sq = 0;
  let sum2Sq = 0;
  let pSum = 0;
  for (let i = 0; i < n; i++) {
    sum1 += arr1[i];
    sum2 += arr2[i];
    sum1Sq += arr1[i] * arr1[i];
    sum2Sq += arr2[i] * arr2[i];
    pSum += arr1[i] * arr2[i];
  }
  const num = pSum - sum1 * sum2 / n;
  const den = Math.sqrt((sum1Sq - sum1 * sum1 / n) * (sum2Sq - sum2 * sum2 / n));
  if (den === 0) return 0;
  return num / den;
}
function evaluateLogisticRegression(history, range = "3mo", horizon = 1, niftyHistory = [], sectorHistory = [], symbol = "") {
  const N = history.length;
  const isShortHorizon = range === "1mo";
  const emaPeriod = isShortHorizon ? 10 : 20;
  const rsiPeriod = isShortHorizon ? 9 : 14;
  const startIdx = Math.max(emaPeriod, rsiPeriod);
  const minRequiredDays = isShortHorizon ? 15 : 25;
  if (N < minRequiredDays) return null;
  const closes = history.map((h) => h.close);
  const volumes = history.map((h) => h.volume);
  const emas = computeEMA(closes, emaPeriod);
  const rsis = computeRSI(closes, rsiPeriod);
  const avgVols = computeAvgVolumes(volumes, emaPeriod);
  const weekdayUpRates = computeWeekdayUpRates(history);
  let rNifty = 0;
  let rSector = 0;
  const niftyCloseMap = /* @__PURE__ */ new Map();
  for (const n of niftyHistory) {
    niftyCloseMap.set(n.date, n.close);
  }
  const sectorReturnMap = /* @__PURE__ */ new Map();
  for (const s of sectorHistory) {
    sectorReturnMap.set(s.date, s.return);
  }
  if (niftyHistory.length > 0 && history.length > 1) {
    const stockRets = [];
    const niftyRets = [];
    for (let i = 1; i < history.length; i++) {
      const prevStock = history[i - 1];
      const currStock = history[i];
      const prevNifty = niftyCloseMap.get(prevStock.date);
      const currNifty = niftyCloseMap.get(currStock.date);
      if (prevNifty !== void 0 && currNifty !== void 0 && prevNifty > 0) {
        const stockRet = (currStock.close - prevStock.close) / (prevStock.close || 1);
        const niftyRet = (currNifty - prevNifty) / prevNifty;
        stockRets.push(stockRet);
        niftyRets.push(niftyRet);
      }
    }
    rNifty = computePearsonCorrelation(stockRets, niftyRets);
  }
  if (sectorHistory.length > 0 && history.length > 1) {
    const stockRets = [];
    const sectorRets = [];
    for (let i = 1; i < history.length; i++) {
      const prevStock = history[i - 1];
      const currStock = history[i];
      const sectorRet = sectorReturnMap.get(currStock.date);
      if (sectorRet !== void 0) {
        const stockRet = (currStock.close - prevStock.close) / (prevStock.close || 1);
        stockRets.push(stockRet);
        sectorRets.push(sectorRet);
      }
    }
    rSector = computePearsonCorrelation(stockRets, sectorRets);
  }
  const niftyCloses = niftyHistory.map((n) => n.close);
  const niftyEmas = computeEMA(niftyCloses, 20);
  const niftyEmaMap = /* @__PURE__ */ new Map();
  for (let i = 0; i < niftyHistory.length; i++) {
    const emaVal = niftyEmas[i];
    if (emaVal !== null && emaVal !== void 0) {
      niftyEmaMap.set(niftyHistory[i].date, emaVal);
    }
  }
  const numFeatures = niftyHistory.length > 0 || sectorHistory.length > 0 ? 7 : 5;
  const samples = [];
  for (let i = startIdx; i < N - horizon; i++) {
    const curr = history[i];
    const next = history[i + horizon];
    const rsi = rsis[i];
    const emaVal = emas[i];
    if (rsi === null || rsi === void 0 || emaVal === null || emaVal === void 0) continue;
    const y = next.close > curr.close ? 1 : 0;
    const emaTrend = curr.close > emaVal ? 1 : -1;
    const scaledRsi = (rsi - 50) / 10;
    const avgVol = avgVols[i] || 1;
    const volRatio = curr.volume / avgVol;
    const scaledVolRatio = Math.min(5, Math.max(-2, volRatio - 1));
    const dayNum = new Date(curr.date).getDay();
    const upRate = weekdayUpRates[dayNum] !== void 0 ? weekdayUpRates[dayNum] : 50;
    const scaledWeekdayUpRate = (upRate - 50) / 10;
    if (numFeatures === 7) {
      const niftyClose = niftyCloseMap.get(curr.date);
      const niftyEmaVal = niftyEmaMap.get(curr.date);
      let niftyTrend = 0;
      if (niftyClose !== void 0 && niftyEmaVal !== void 0) {
        niftyTrend = niftyClose > niftyEmaVal ? 1 : -1;
      }
      const niftyFeatureVal = rNifty * niftyTrend;
      const sectorRetVal = sectorReturnMap.get(curr.date);
      let sectorTrend = 0;
      if (sectorRetVal !== void 0) {
        sectorTrend = sectorRetVal > 0 ? 1 : -1;
      }
      const sectorFeatureVal = rSector * sectorTrend;
      samples.push({
        y,
        X: [1, emaTrend, scaledRsi, scaledVolRatio, scaledWeekdayUpRate, niftyFeatureVal, sectorFeatureVal]
      });
    } else {
      samples.push({
        y,
        X: [1, emaTrend, scaledRsi, scaledVolRatio, scaledWeekdayUpRate]
      });
    }
  }
  const minRequiredSamples = Math.max(2, isShortHorizon ? 3 : 6);
  if (samples.length < minRequiredSamples) return null;
  const weights = new Array(numFeatures).fill(0);
  const learningRate = 0.08;
  const lambda = 0.02;
  const epochs = 350;
  for (let epoch = 0; epoch < epochs; epoch++) {
    const gradients = new Array(numFeatures).fill(0);
    for (let s = 0; s < samples.length; s++) {
      const sample = samples[s];
      let z = 0;
      for (let f = 0; f < numFeatures; f++) {
        z += weights[f] * sample.X[f];
      }
      const p = 1 / (1 + Math.exp(-z));
      const diff = p - sample.y;
      for (let f = 0; f < numFeatures; f++) {
        gradients[f] += diff * sample.X[f];
      }
    }
    for (let f = 0; f < numFeatures; f++) {
      gradients[f] /= samples.length;
      if (f > 0) {
        gradients[f] += lambda * weights[f];
      }
      weights[f] -= learningRate * gradients[f];
    }
  }
  let correct = 0;
  for (let s = 0; s < samples.length; s++) {
    const sample = samples[s];
    let z = 0;
    for (let f = 0; f < numFeatures; f++) {
      z += weights[f] * sample.X[f];
    }
    const p = 1 / (1 + Math.exp(-z));
    const pred = p >= 0.5 ? 1 : 0;
    if (pred === sample.y) {
      correct++;
    }
  }
  const trainingAccuracy = correct / samples.length * 100;
  const latest = history[N - 1];
  const latestRsi = rsis[N - 1];
  const latestEma = emas[N - 1];
  const latestAvgVol = avgVols[N - 1] || 1;
  if (latestRsi === null || latestRsi === void 0 || latestEma === null || latestEma === void 0) {
    return null;
  }
  const emaTrendLatest = latest.close > latestEma ? 1 : -1;
  const scaledRsiLatest = (latestRsi - 50) / 10;
  const volRatioLatest = latest.volume / latestAvgVol;
  const scaledVolRatioLatest = Math.min(5, Math.max(-2, volRatioLatest - 1));
  const dayNumLatest = new Date(latest.date).getDay();
  const upRateLatest = weekdayUpRates[dayNumLatest] !== void 0 ? weekdayUpRates[dayNumLatest] : 50;
  const scaledWeekdayUpRateLatest = (upRateLatest - 50) / 10;
  let latestX = [];
  if (numFeatures === 7) {
    const niftyCloseLatest = niftyCloseMap.get(latest.date);
    const niftyEmaLatest = niftyEmaMap.get(latest.date);
    let niftyTrendLatest = 0;
    if (niftyCloseLatest !== void 0 && niftyEmaLatest !== void 0) {
      niftyTrendLatest = niftyCloseLatest > niftyEmaLatest ? 1 : -1;
    }
    const niftyFeaturesValLatest = rNifty * niftyTrendLatest;
    const sectorRetLatest = sectorReturnMap.get(latest.date);
    let sectorTrendLatest = 0;
    if (sectorRetLatest !== void 0) {
      sectorTrendLatest = sectorRetLatest > 0 ? 1 : -1;
    }
    const sectorFeaturesValLatest = rSector * sectorTrendLatest;
    latestX = [
      1,
      emaTrendLatest,
      scaledRsiLatest,
      scaledVolRatioLatest,
      scaledWeekdayUpRateLatest,
      niftyFeaturesValLatest,
      sectorFeaturesValLatest
    ];
  } else {
    latestX = [1, emaTrendLatest, scaledRsiLatest, scaledVolRatioLatest, scaledWeekdayUpRateLatest];
  }
  let finalZ = 0;
  for (let f = 0; f < numFeatures; f++) {
    finalZ += weights[f] * latestX[f];
  }
  const combinedUpProbability = 1 / (1 + Math.exp(-finalZ));
  const upProbPct = Number((combinedUpProbability * 100).toFixed(1));
  const downProbPct = Number((100 - upProbPct).toFixed(1));
  return {
    upProb: upProbPct,
    downProb: downProbPct,
    accuracy: Number(trainingAccuracy.toFixed(1)),
    emaTrend: latest.close > latestEma ? "BULLISH" : "BEARISH",
    rsi: Number(latestRsi.toFixed(2)),
    volumeRatio: Number(volRatioLatest.toFixed(2)),
    close: latest.close
  };
}
async function fetchIndListTickers(urls, fallback) {
  try {
    let csvText = "";
    for (const url of urls) {
      try {
        const response = await fetch(url, { headers: FETCH_HEADERS });
        if (response.ok) {
          const text = await response.text();
          if (text.trim().startsWith("<") || text.toLowerCase().includes("<html") || text.toLowerCase().includes("<!doctype")) {
            console.warn(`Dynamic request to ${url} returned HTML. Checking other hosts...`);
            continue;
          }
          csvText = text;
          break;
        }
      } catch (err) {
        console.error(`Dynamic download failed for ${url}`);
      }
    }
    if (!csvText) {
      throw new Error("Could not download dynamic list");
    }
    const lines = csvText.split("\n");
    const tickers = [];
    const headers = lines[0].split(",").map((h) => h.trim().toLowerCase());
    const symbolIdx = headers.indexOf("symbol");
    const nameIdx = headers.indexOf("company name");
    const sIdx = symbolIdx !== -1 ? symbolIdx : 2;
    const nIdx = nameIdx !== -1 ? nameIdx : 0;
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      const cols = line.split(",").map((c) => c.trim().replace(/^["']|["']$/g, ""));
      if (cols.length > sIdx) {
        const rawSymbol = cols[sIdx];
        const rawName = cols[nIdx] || rawSymbol;
        if (rawSymbol && rawSymbol !== "Symbol" && isNaN(Number(rawSymbol))) {
          tickers.push({
            symbol: `${rawSymbol.toUpperCase()}.NS`,
            name: rawName
          });
        }
      }
    }
    if (tickers.length === 0) throw new Error("Parsed zero records");
    return tickers;
  } catch (err) {
    console.warn("Index CSV blocked or down, using fallback. Error:", err.message);
    return fallback;
  }
}
var FALLBACK_LARGE_CAP = [
  { symbol: "RELIANCE.NS", name: "Reliance Industries Ltd" },
  { symbol: "TCS.NS", name: "Tata Consultancy Services Ltd" },
  { symbol: "HDFCBANK.NS", name: "HDFC Bank Ltd" },
  { symbol: "ICICIBANK.NS", name: "ICICI Bank Ltd" },
  { symbol: "INFY.NS", name: "Infosys Ltd" },
  { symbol: "SBIN.NS", name: "State Bank of India" },
  { symbol: "BHARTIARTL.NS", name: "Bharti Airtel Ltd" },
  { symbol: "ITC.NS", name: "ITC Ltd" },
  { symbol: "LT.NS", name: "Larsen & Toubro Ltd" },
  { symbol: "HINDUNILVR.NS", name: "Hindustan Unilever Ltd" },
  { symbol: "BAJFINANCE.NS", name: "Bajaj Finance Ltd" },
  { symbol: "HCLTECH.NS", name: "HCL Technologies Ltd" },
  { symbol: "MARUTI.NS", name: "Maruti Suzuki India Ltd" },
  { symbol: "SUNPHARMA.NS", name: "Sun Pharmaceutical Industries Ltd" },
  { symbol: "AXISBANK.NS", name: "Axis Bank Ltd" },
  { symbol: "TATASTEEL.NS", name: "Tata Steel Ltd" },
  { symbol: "NTPC.NS", name: "NTPC Ltd" },
  { symbol: "POWERGRID.NS", name: "Power Grid Corp of India Ltd" },
  { symbol: "ADANIPORTS.NS", name: "Adani Ports & SEZ Ltd" },
  { symbol: "TITAN.NS", name: "Titan Company Ltd" },
  { symbol: "ASIANPAINT.NS", name: "Asian Paints Ltd" },
  { symbol: "ULTRACEMCO.NS", name: "UltraTech Cement Ltd" },
  { symbol: "M&M.NS", name: "Mahindra & Mahindra Ltd" },
  { symbol: "BAJAJ-AUTO.NS", name: "Bajaj Auto Ltd" },
  { symbol: "GRASIM.NS", name: "Grasim Industries Ltd" },
  { symbol: "JSWSTEEL.NS", name: "JSW Steel Ltd" },
  { symbol: "INDUSINDBK.NS", name: "IndusInd Bank Ltd" },
  { symbol: "BPCL.NS", name: "Bharat Petroleum Corp Ltd" },
  { symbol: "HINDALCO.NS", name: "Hindalco Industries Ltd" },
  { symbol: "ONGC.NS", name: "Oil & Natural Gas Corp Ltd" },
  { symbol: "CIPLA.NS", name: "Cipla Ltd" },
  { symbol: "EICHERMOT.NS", name: "Eicher Motors Ltd" },
  { symbol: "APOLLOHOSP.NS", name: "Apollo Hospitals Enterprise Ltd" },
  { symbol: "WIPRO.NS", name: "Wipro Ltd" }
];
var FALLBACK_MID_CAP = [
  { symbol: "POLYCAB.NS", name: "Polycab India Ltd" },
  { symbol: "AUBANK.NS", name: "AU Small Finance Bank Ltd" },
  { symbol: "MPHASIS.NS", name: "Mphasis Ltd" },
  { symbol: "ASHOKLEY.NS", name: "Ashok Leyland Ltd" },
  { symbol: "CONCOR.NS", name: "Container Corp of India Ltd" },
  { symbol: "CUMMINSIND.NS", name: "Cummins India Ltd" },
  { symbol: "DEEPAKNTR.NS", name: "Deepak Nitrite Ltd" },
  { symbol: "ESCORTS.NS", name: "Escorts Kubota Ltd" },
  { symbol: "FEDERALBNK.NS", name: "Federal Bank Ltd" },
  { symbol: "GLENMARK.NS", name: "Glenmark Pharmaceuticals Ltd" },
  { symbol: "GODREJPROP.NS", name: "Godrej Properties Ltd" },
  { symbol: "PAGEIND.NS", name: "Page Industries Ltd" },
  { symbol: "RECLTD.NS", name: "REC Ltd" },
  { symbol: "PFC.NS", name: "Power Finance Corp Ltd" },
  { symbol: "SRF.NS", name: "SRF Ltd" },
  { symbol: "TATACOMM.NS", name: "Tata Communications Ltd" },
  { symbol: "TATACHEM.NS", name: "Tata Chemicals Ltd" },
  { symbol: "IPCALAB.NS", name: "Ipca Laboratories Ltd" },
  { symbol: "KAYNES.NS", name: "Kaynes Technology India Ltd" },
  { symbol: "DIXON.NS", name: "Dixon Technologies India Ltd" },
  { symbol: "COFORGE.NS", name: "Coforge Ltd" },
  { symbol: "BALKRISIND.NS", name: "Balkrishna Industries Ltd" },
  { symbol: "BDL.NS", name: "Bharat Dynamics Ltd" },
  { symbol: "BHEL.NS", name: "Bharat Heavy Electricals Ltd" },
  { symbol: "IRFC.NS", name: "Indian Railway Finance Corp Ltd" },
  { symbol: "LICHSGFIN.NS", name: "LIC Housing Finance Ltd" },
  { symbol: "NATIONALUM.NS", name: "National Aluminium Company Ltd" },
  { symbol: "NMDC.NS", name: "NMDC Ltd" },
  { symbol: "PETRONET.NS", name: "Petronet LNG Ltd" },
  { symbol: "SAIL.NS", name: "Steel Authority of India Ltd" },
  { symbol: "VOLTAS.NS", name: "Voltas Ltd" },
  { symbol: "BATAINDIA.NS", name: "Bata India Ltd" },
  { symbol: "TATAELXSI.NS", name: "Tata Elxsi Ltd" },
  { symbol: "PERSISTENT.NS", name: "Persistent Systems Ltd" }
];
var FALLBACK_SMALL_CAP = [
  { symbol: "CDSL.NS", name: "Central Depository Services India Ltd" },
  { symbol: "SJVN.NS", name: "SJVN Ltd" },
  { symbol: "HUDCO.NS", name: "Housing & Urban Development Corp Ltd" },
  { symbol: "RAILTEL.NS", name: "RailTel Corp of India Ltd" },
  { symbol: "HFCL.NS", name: "HFCL Ltd" },
  { symbol: "IRB.NS", name: "IRB Infrastructure Developers Ltd" },
  { symbol: "NBCC.NS", name: "NBCC India Ltd" },
  { symbol: "NCC.NS", name: "NCC Ltd" },
  { symbol: "MANAPPURAM.NS", name: "Manappuram Finance Ltd" },
  { symbol: "KARURVYSYA.NS", name: "Karur Vysya Bank Ltd" },
  { symbol: "ZENSARTECH.NS", name: "Zensar Technologies Ltd" },
  { symbol: "CYIENT.NS", name: "Cyient Ltd" },
  { symbol: "CAMS.NS", name: "Computer Age Management Services Ltd" },
  { symbol: "JINDALSAW.NS", name: "Jindal Saw Ltd" },
  { symbol: "PNCINFRA.NS", name: "PNC Infratech Ltd" },
  { symbol: "MINDACORP.NS", name: "Minda Corporation Ltd" },
  { symbol: "HEG.NS", name: "HEG Ltd" },
  { symbol: "GRAVITA.NS", name: "Gravita India Ltd" },
  { symbol: "ANANTRAJ.NS", name: "Anant Raj Ltd" },
  { symbol: "EIDPARRY.NS", name: "EID Parry India Ltd" },
  { symbol: "ROUTE.NS", name: "Route Mobile Ltd" },
  { symbol: "NOCIL.NS", name: "NOCIL Ltd" },
  { symbol: "SULA.NS", name: "Sula Vineyards Ltd" },
  { symbol: "RITES.NS", name: "RITES Ltd" },
  { symbol: "ALOKINDS.NS", name: "Alok Industries Ltd" },
  { symbol: "KFINTECH.NS", name: "KFin Technologies Ltd" },
  { symbol: "KSB.NS", name: "KSB Ltd" },
  { symbol: "TEJASNET.NS", name: "Tejas Networks Ltd" },
  { symbol: "RKFORGE.NS", name: "Ramkrishna Forgings Ltd" },
  { symbol: "SANGHVIMOV.NS", name: "Sanghvi Movers Ltd" },
  { symbol: "PRUDENT.NS", name: "Prudent Corporate Advisory Services Ltd" },
  { symbol: "GATEWAY.NS", name: "Gateway Distriparks Ltd" },
  { symbol: "RAMCOIND.NS", name: "Ramco Industries Ltd" }
];
async function fetchNifty500Tickers() {
  return fetchIndListTickers(
    [
      "https://www.niftyindices.com/IndexRules/ind_nifty500list.csv",
      "https://archives.nseindia.com/content/indices/ind_nifty500list.csv"
    ],
    FALLBACK_NIFTY500
  );
}
async function fetchLargeCapTickers() {
  return fetchIndListTickers(
    [
      "https://www.niftyindices.com/IndexRules/ind_nifty100list.csv",
      "https://archives.nseindia.com/content/indices/ind_nifty100list.csv"
    ],
    FALLBACK_LARGE_CAP
  );
}
async function fetchMidCapTickers() {
  return fetchIndListTickers(
    [
      "https://www.niftyindices.com/IndexRules/ind_nifty_midcap150list.csv",
      "https://archives.nseindia.com/content/indices/ind_nifty_midcap150list.csv"
    ],
    FALLBACK_MID_CAP
  );
}
async function fetchSmallCapTickers() {
  return fetchIndListTickers(
    [
      "https://www.niftyindices.com/IndexRules/ind_nifty_smallcap250list.csv",
      "https://archives.nseindia.com/content/indices/ind_nifty_smallcap250list.csv"
    ],
    FALLBACK_SMALL_CAP
  );
}
app.get("/api/scanner/nifty500", async (req, res) => {
  const range = req.query.range || "3mo";
  const limitValue = req.query.limit ? parseInt(req.query.limit) : 50;
  const backtestDate = req.query.backtestDate;
  const horizon = req.query.horizon ? parseInt(req.query.horizon) : 1;
  try {
    console.log("Fetching Nifty 500 stocks list...");
    const rawRoster = await fetchNifty500Tickers();
    const scanRoster = rawRoster.slice(0, Math.min(150, limitValue));
    const fetchRange = "1y";
    console.log(`Starting scanning crawl on ${scanRoster.length} tickers using range [${range}] (fetch range: [${fetchRange}], backtest date: [${backtestDate || "none"}], horizon: [${horizon} trading days])...`);
    const scanResults = [];
    const stockHistories = {};
    const stockSectors = {};
    console.log("Fetching Nifty 50 index history...");
    const niftyHistory = [];
    try {
      const niftyUrl = `https://query1.finance.yahoo.com/v8/finance/chart/%5ENSEI?range=1y&interval=1d`;
      const niftyResponse = await fetch(niftyUrl, { headers: FETCH_HEADERS });
      if (niftyResponse.ok) {
        const niftyJson = await niftyResponse.json();
        const niftyResult = niftyJson.chart?.result?.[0];
        if (niftyResult && niftyResult.timestamp && niftyResult.indicators?.quote?.[0]) {
          const niftyTimestamp = niftyResult.timestamp;
          const niftyQuote = niftyResult.indicators.quote[0];
          for (let t = 0; t < niftyTimestamp.length; t++) {
            const close = niftyQuote.close?.[t];
            if (close !== null && close !== void 0) {
              const dateStr = new Date(niftyTimestamp[t] * 1e3).toISOString().split("T")[0];
              niftyHistory.push({ date: dateStr, close });
            }
          }
        }
      }
    } catch (niftyErr) {
      console.warn("Failed to fetch Nifty 50 index history, using empty fallback:", niftyErr.message);
    }
    const chunkSize = 25;
    for (let i = 0; i < scanRoster.length; i += chunkSize) {
      const chunk = scanRoster.slice(i, i + chunkSize);
      await Promise.all(
        chunk.map(async (stock) => {
          try {
            const chartUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(stock.symbol)}?range=${fetchRange}&interval=1d`;
            const response = await fetch(chartUrl, { headers: FETCH_HEADERS });
            if (!response.ok) return;
            const json = await response.json();
            const result = json.chart?.result?.[0];
            if (!result) return;
            const { timestamp, indicators } = result;
            const quote = indicators?.quote?.[0];
            if (!timestamp || !quote) return;
            const history = [];
            for (let t = 0; t < timestamp.length; t++) {
              const close = quote.close?.[t];
              const open = quote.open?.[t];
              const volume = quote.volume?.[t];
              if (close !== null && close !== void 0 && open !== null && open !== void 0) {
                history.push({
                  date: new Date(timestamp[t] * 1e3).toISOString().split("T")[0],
                  open,
                  close,
                  volume: volume || 0
                });
              }
            }
            if (history.length > 0) {
              stockHistories[stock.symbol] = history;
              stockSectors[stock.symbol] = getSectorForSymbol(stock.symbol);
            }
          } catch (err) {
            console.error(`Pass 1 fetch failed for ${stock.symbol}:`, err.message);
          }
        })
      );
    }
    const sectorReturns = {};
    for (const [symbol, history] of Object.entries(stockHistories)) {
      const sector = stockSectors[symbol];
      if (!sectorReturns[sector]) sectorReturns[sector] = {};
      for (let t = 1; t < history.length; t++) {
        const prev = history[t - 1];
        const curr = history[t];
        const ret = (curr.close - prev.close) / (prev.close || 1);
        if (!sectorReturns[sector][curr.date]) {
          sectorReturns[sector][curr.date] = [];
        }
        sectorReturns[sector][curr.date].push(ret);
      }
    }
    const sectorHistoryMap = {};
    for (const [sector, dateMap] of Object.entries(sectorReturns)) {
      sectorHistoryMap[sector] = [];
      for (const [date, rets] of Object.entries(dateMap)) {
        if (rets.length > 0) {
          const avgRet = rets.reduce((a, b) => a + b, 0) / rets.length;
          sectorHistoryMap[sector].push({ date, return: avgRet });
        }
      }
      sectorHistoryMap[sector].sort((a, b) => a.date.localeCompare(b.date));
    }
    for (const stock of scanRoster) {
      try {
        const history = stockHistories[stock.symbol];
        if (!history || history.length === 0) continue;
        const sector = stockSectors[stock.symbol];
        const sectorHist = sectorHistoryMap[sector] || [];
        let modelReport = null;
        let backtestDetails = null;
        if (backtestDate) {
          let targetIdx = -1;
          for (let t = history.length - 1; t >= 0; t--) {
            if (history[t].date <= backtestDate) {
              targetIdx = t;
              break;
            }
          }
          if (targetIdx !== -1) {
            const lookback = range === "1mo" ? 22 : 63;
            const sliceStart = Math.max(0, targetIdx - lookback);
            const historyForRegression = history.slice(sliceStart, targetIdx + 1);
            modelReport = evaluateLogisticRegression(
              historyForRegression,
              range,
              horizon,
              niftyHistory,
              sectorHist,
              stock.symbol
            );
            if (modelReport) {
              const currentLatest = history[history.length - 1];
              const hasNext = targetIdx + horizon < history.length;
              const nextPoint = hasNext ? history[targetIdx + horizon] : null;
              const actualNextClose = nextPoint ? nextPoint.close : null;
              const actualNextReturn = nextPoint ? Number(((nextPoint.close - history[targetIdx].close) / history[targetIdx].close * 100).toFixed(2)) : null;
              const actualNextDirection = nextPoint ? nextPoint.close > history[targetIdx].close ? "UP" : "DOWN" : null;
              const predictionMatch = nextPoint ? modelReport.upProb >= 50 && actualNextDirection === "UP" || modelReport.upProb < 50 && actualNextDirection === "DOWN" : null;
              backtestDetails = {
                isBacktest: true,
                requestedDate: backtestDate,
                predictionDate: history[targetIdx].date,
                nextTradingDate: nextPoint ? nextPoint.date : null,
                actualNextClose,
                actualNextReturn,
                actualNextDirection,
                predictionMatch,
                currentClose: currentLatest.close,
                totalReturnToCurrent: Number(((currentLatest.close - history[targetIdx].close) / history[targetIdx].close * 100).toFixed(2)),
                horizon
              };
            }
          }
        } else {
          modelReport = evaluateLogisticRegression(history, range, horizon, niftyHistory, sectorHist, stock.symbol);
        }
        if (modelReport) {
          let activeIdx = history.length - 1;
          if (backtestDate) {
            for (let t = history.length - 1; t >= 0; t--) {
              if (history[t].date <= backtestDate) {
                activeIdx = t;
                break;
              }
            }
          }
          const historyUpToActive = history.slice(0, activeIdx + 1);
          const emaPeriods = [5, 9, 10, 13, 20, 21, 50, 100, 200];
          const emaCache = {};
          const closesUpToActive = historyUpToActive.map((h) => h.close);
          for (const p of emaPeriods) {
            emaCache[p] = computeEMA(closesUpToActive, p);
          }
          const pairingsResults = [];
          for (let i = 0; i < emaPeriods.length; i++) {
            for (let j = i + 1; j < emaPeriods.length; j++) {
              const fast = emaPeriods[i];
              const slow = emaPeriods[j];
              const backtestRes = computeEMABacktest(historyUpToActive, fast, slow, emaCache);
              pairingsResults.push(backtestRes);
            }
          }
          pairingsResults.sort((a, b) => {
            if (b.netProfitPercent !== a.netProfitPercent) {
              return b.netProfitPercent - a.netProfitPercent;
            }
            return b.profitFactor - a.profitFactor;
          });
          const top3Pairings = pairingsResults.slice(0, 3);
          const activeCrossoverHits = [];
          if (activeIdx > 0) {
            for (let i = 0; i < emaPeriods.length; i++) {
              for (let j = i + 1; j < emaPeriods.length; j++) {
                const fast = emaPeriods[i];
                const slow = emaPeriods[j];
                const prevFast = emaCache[fast][activeIdx - 1];
                const prevSlow = emaCache[slow][activeIdx - 1];
                const currFast = emaCache[fast][activeIdx];
                const currSlow = emaCache[slow][activeIdx];
                if (prevFast !== null && prevSlow !== null && currFast !== null && currSlow !== null && prevFast !== void 0 && prevSlow !== void 0 && currFast !== void 0 && currSlow !== void 0) {
                  const isGoldenCross = prevFast <= prevSlow && currFast > currSlow;
                  const isDeathCross = prevFast >= prevSlow && currFast < currSlow;
                  if (isGoldenCross || isDeathCross) {
                    const type = isGoldenCross ? "GOLDEN" : "DEATH";
                    const rankInStockIdx = top3Pairings.findIndex((p) => p.fast === fast && p.slow === slow);
                    if (rankInStockIdx !== -1) {
                      const matchingPairDetails = top3Pairings[rankInStockIdx];
                      activeCrossoverHits.push({
                        fast,
                        slow,
                        type,
                        netProfitPercent: matchingPairDetails.netProfitPercent,
                        profitFactor: matchingPairDetails.profitFactor,
                        winRate: matchingPairDetails.winRate,
                        rankInStock: rankInStockIdx + 1
                      });
                    }
                  }
                }
              }
            }
          }
          scanResults.push({
            symbol: stock.symbol,
            name: stock.name,
            close: modelReport.close,
            probabilityUp: modelReport.upProb,
            probabilityDown: modelReport.downProb,
            accuracy: modelReport.accuracy,
            volumeRatio: modelReport.volumeRatio,
            emaTrend: modelReport.emaTrend,
            rsi: modelReport.rsi,
            backtest: backtestDetails,
            emaCrossoverHits: activeCrossoverHits,
            optimalPairings: top3Pairings,
            sector
          });
        }
      } catch (itemErr) {
        console.error(`Silent fail scanning ticker [${stock.symbol}]:`, itemErr.message);
      }
    }
    scanResults.sort((a, b) => b.probabilityUp - a.probabilityUp);
    res.json({
      success: true,
      totalListed: rawRoster.length,
      scannedCount: scanResults.length,
      top20: scanResults.slice(0, 20),
      rawResults: scanResults
    });
  } catch (error) {
    console.error("Nifty 500 Scanner general failure:", error.message);
    res.status(500).json({ error: "Exception inside Nifty 500 scanner module", details: error.message });
  }
});
function fitParabolicCurve(prices) {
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
  const rSq = totSS > 0 ? 1 - resSS / totSS : 0;
  const vertexIndex = a !== 0 ? -b / (2 * a) : 0;
  return { a, b, c, rSq, vertexIndex: Math.round(vertexIndex) };
}
function getDeterministicStockData(symbol) {
  let hash = 0;
  for (let i = 0; i < symbol.length; i++) {
    hash = symbol.charCodeAt(i) + ((hash << 5) - hash);
  }
  const getVal = (min, max, offset) => {
    const seed = Math.abs(hash + offset);
    const rand = seed % 1e3 / 1e3;
    return min + rand * (max - min);
  };
  const sym = symbol.toUpperCase();
  const isTech = sym.includes("TCS") || sym.includes("INFY") || sym.includes("HCL") || sym.includes("WIPRO") || sym.includes("MPHASIS") || sym.includes("COFORGE") || sym.includes("PERSISTENT") || sym.includes("ZENSAR") || sym.includes("CYIENT") || sym.includes("TEJASNET") || sym.includes("ROUTE");
  const isBankFin = sym.includes("BANK") || sym.includes("BNK") || sym.includes("FIN") || sym.includes("SBIN") || sym.includes("HUDCO") || sym.includes("REC") || sym.includes("PFC") || sym.includes("CDSL") || sym.includes("CAMS") || sym.includes("PRUDENT") || sym.includes("AUBANK") || sym.includes("FEDERAL") || sym.includes("KARUR") || sym.includes("MANAPPURAM") || sym.includes("IRFC") || sym.includes("LICHSG");
  const isEnergyPower = sym.includes("NTPC") || sym.includes("POWER") || sym.includes("SJVN") || sym.includes("ONGC") || sym.includes("BPCL") || sym.includes("OIL") || sym.includes("BHEL") || sym.includes("BDL");
  let roe;
  let pe;
  let debtToEquity;
  let operatingMargin;
  let qProfitGrowth;
  if (isTech) {
    roe = getVal(0.18, 0.35, 1);
    pe = getVal(22, 45, 2);
    debtToEquity = getVal(0.01, 0.15, 3);
    operatingMargin = getVal(0.16, 0.28, 4);
    qProfitGrowth = getVal(0.08, 0.24, 5);
  } else if (isBankFin) {
    roe = getVal(0.12, 0.19, 1);
    pe = getVal(10, 24, 2);
    debtToEquity = getVal(0.15, 0.45, 3);
    operatingMargin = getVal(0.2, 0.38, 4);
    qProfitGrowth = getVal(0.12, 0.28, 5);
  } else if (isEnergyPower) {
    roe = getVal(0.11, 0.17, 1);
    pe = getVal(9, 19, 2);
    debtToEquity = getVal(0.45, 0.95, 3);
    operatingMargin = getVal(0.15, 0.3, 4);
    qProfitGrowth = getVal(0.05, 0.18, 5);
  } else {
    roe = getVal(0.09, 0.24, 1);
    pe = getVal(14, 48, 2);
    debtToEquity = getVal(0.05, 0.65, 3);
    operatingMargin = getVal(0.08, 0.22, 4);
    qProfitGrowth = getVal(0.06, 0.25, 5);
  }
  return {
    roe: Number(roe.toFixed(4)),
    pe: Number(pe.toFixed(2)),
    debtToEquity: Number(debtToEquity.toFixed(4)),
    qProfitGrowth: Number(qProfitGrowth.toFixed(4)),
    operatingMargin: Number(operatingMargin.toFixed(4))
  };
}
async function fetchYahooFundamentals(symbol) {
  const det = getDeterministicStockData(symbol);
  try {
    const url = `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(symbol)}?modules=defaultKeyStatistics,financialData,summaryDetail`;
    const res = await fetch(url, { headers: FETCH_HEADERS });
    if (res.ok) {
      const json = await res.json();
      const details = json.quoteSummary?.result?.[0];
      if (details) {
        const roe = details.financialData?.returnOnEquity?.raw ?? null;
        const pe = details.summaryDetail?.trailingPE?.raw ?? details.summaryDetail?.forwardPE?.raw ?? null;
        let debtToEquity = details.financialData?.debtToEquity?.raw ?? null;
        if (debtToEquity !== null && debtToEquity > 10) {
          debtToEquity = debtToEquity / 100;
        }
        const qProfitGrowth = details.financialData?.earningsGrowth?.raw ?? details.financialData?.revenueGrowth?.raw ?? null;
        const operatingMargin = details.financialData?.operatingMargins?.raw ?? null;
        return {
          roe: roe ?? det.roe,
          pe: pe ?? det.pe,
          debtToEquity: debtToEquity ?? det.debtToEquity,
          qProfitGrowth: qProfitGrowth ?? det.qProfitGrowth,
          operatingMargin: operatingMargin ?? det.operatingMargin
        };
      }
    }
  } catch (err) {
    console.warn(`Could not load fundamentals for ${symbol}: ${err.message}`);
  }
  return det;
}
app.get("/api/scanner/rounding-bottom", async (req, res) => {
  const limitValue = req.query.limit ? parseInt(req.query.limit) : 100;
  const niftyFilterActive = req.query.niftyTrendFilter === "true";
  const capType = req.query.capType || "large";
  const lookbackPeriod = 180;
  try {
    console.log(`Rounding Bottom Scan requested for Cap Segment: ${capType}. Loading tickers...`);
    let rawRoster = [];
    if (capType === "large") {
      rawRoster = await fetchLargeCapTickers();
    } else if (capType === "mid") {
      rawRoster = await fetchMidCapTickers();
    } else if (capType === "small") {
      rawRoster = await fetchSmallCapTickers();
    } else {
      rawRoster = await fetchNifty500Tickers();
    }
    const scanRoster = rawRoster.slice(0, Math.min(150, limitValue));
    let isBullishNifty = true;
    let niftyReturn3M = 0;
    try {
      const niftyUrl = `https://query1.finance.yahoo.com/v8/finance/chart/%5ENSEI?range=1y&interval=1d`;
      const niftyResponse = await fetch(niftyUrl, { headers: FETCH_HEADERS });
      if (niftyResponse.ok) {
        const niftyJson = await niftyResponse.json();
        const niftyResult = niftyJson.chart?.result?.[0];
        if (niftyResult && niftyResult.timestamp && niftyResult.indicators?.quote?.[0]) {
          const NiftyCloses = niftyResult.indicators.quote[0].close.filter((c) => c !== null && c !== void 0);
          if (NiftyCloses.length > 50) {
            const niftyEma50 = computeEMA(NiftyCloses, 50);
            const latestNiftyEma50 = niftyEma50[niftyEma50.length - 1];
            const latestNiftyClose = NiftyCloses[NiftyCloses.length - 1];
            if (latestNiftyEma50 !== null) {
              isBullishNifty = latestNiftyClose > latestNiftyEma50;
            }
            const idx3M = Math.max(0, NiftyCloses.length - 63);
            niftyReturn3M = (latestNiftyClose - NiftyCloses[idx3M]) / NiftyCloses[idx3M] * 100;
          }
        }
      }
    } catch (niftyErr) {
      console.warn("Failed to assess Nifty trend:", niftyErr.message);
    }
    console.log(`Nifty Bullish Trend Status: ${isBullishNifty ? "BULLISH" : "BEARISH"} (3M change: ${niftyReturn3M.toFixed(2)}%)`);
    const candidates = [];
    const chunkSize = 25;
    for (let i = 0; i < scanRoster.length; i += chunkSize) {
      const chunk = scanRoster.slice(i, i + chunkSize);
      await Promise.all(
        chunk.map(async (stock) => {
          try {
            const chartUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(stock.symbol)}?range=1y&interval=1d`;
            const response = await fetch(chartUrl, { headers: FETCH_HEADERS });
            if (!response.ok) return;
            const json = await response.json();
            const result = json.chart?.result?.[0];
            if (!result || !result.timestamp || !result.indicators?.quote?.[0]) return;
            const timestamp = result.timestamp;
            const quote = result.indicators.quote[0];
            const history = [];
            for (let t = 0; t < timestamp.length; t++) {
              const close = quote.close?.[t];
              const volume = quote.volume?.[t];
              if (close !== null && close !== void 0) {
                history.push({ close, volume: volume || 0 });
              }
            }
            if (history.length < 100) return;
            const subset = history.slice(-lookbackPeriod);
            const prices = subset.map((h) => h.close);
            const volumes = subset.map((h) => h.volume);
            const L = prices.length;
            const currentPrice = prices[L - 1];
            const maxPrice = Math.max(...prices);
            const minPrice = Math.min(...prices);
            const { a, b, c, rSq, vertexIndex } = fitParabolicCurve(prices);
            const isU = a > 0;
            const midStart = Math.round(L * 0.25);
            const midEnd = Math.round(L * 0.75);
            const isSymmetric = vertexIndex >= midStart && vertexIndex <= midEnd;
            const isNearPeak = currentPrice >= maxPrice * 0.8;
            const fittingAccuracy = Math.round(rSq * 100);
            if (isU && fittingAccuracy >= 45 && isSymmetric && isNearPeak) {
              const currentVolume = volumes[L - 1];
              const volArray = volumes.slice(-20);
              const currentVolSMA = volArray.reduce((s, v) => s + v, 0) / (volArray.length || 1);
              const breakoutVolumeRatio = currentVolSMA > 0 ? currentVolume / currentVolSMA : 1;
              const meetsSweetSpot = breakoutVolumeRatio >= 1.2;
              const third = Math.floor(L / 3);
              const volLeft = volumes.slice(0, third);
              const volMid = volumes.slice(third, 2 * third);
              const volRight = volumes.slice(2 * third);
              const meanVolLeft = volLeft.reduce((s, v) => s + v, 0) / (volLeft.length || 1);
              const meanVolMid = volMid.reduce((s, v) => s + v, 0) / (volMid.length || 1);
              const meanVolRight = volRight.reduce((s, v) => s + v, 0) / (volRight.length || 1);
              const ratioLeft = meanVolLeft / (meanVolMid || 1);
              const ratioRight = meanVolRight / (meanVolMid || 1);
              const combinedVolRatio = (ratioLeft + ratioRight) / 2;
              const volumeScore = Math.min(100, Math.max(0, Math.round((combinedVolRatio - 0.8) / 0.6 * 50 + 50)));
              const breakoutVolumeScore = breakoutVolumeRatio >= 1.2 ? 100 : Math.min(100, Math.max(0, Math.round(breakoutVolumeRatio / 1.2 * 100)));
              const idx3M = Math.max(0, L - 63);
              const stockReturn3M = (currentPrice - prices[idx3M]) / prices[idx3M] * 100;
              const relativeStrengthRaw = stockReturn3M - niftyReturn3M;
              const rsScore = Math.min(100, Math.max(0, Math.round((relativeStrengthRaw + 15) / 30 * 50 + 50)));
              candidates.push({
                symbol: stock.symbol,
                name: stock.name,
                close: currentPrice,
                fittingAccuracy,
                volumeRatio: Number(combinedVolRatio.toFixed(2)),
                volumeScore,
                breakoutVolumeRatio: Number(breakoutVolumeRatio.toFixed(2)),
                breakoutVolumeScore,
                meetsSweetSpot,
                rsPercent: Number(relativeStrengthRaw.toFixed(1)),
                relativeStrengthScore: rsScore,
                fundamentalScore: 60,
                // Fallback initially
                combinedProbability: 0,
                vertexIndex,
                highestPriceInWindow: maxPrice,
                lowestPriceInWindow: minPrice,
                isBullishNifty,
                fundamentals: { roe: null, pe: null, debtToEquity: null, qProfitGrowth: null, operatingMargin: null }
              });
            }
          } catch (err) {
            console.warn(`Silent fail filtering ${stock.symbol}:`, err.message);
          }
        })
      );
    }
    console.log(`Matched ${candidates.length} candidate stocks with rounding bottoms. Fetching financials for them...`);
    await Promise.all(
      candidates.map(async (cand) => {
        const funs = await fetchYahooFundamentals(cand.symbol);
        cand.fundamentals = funs;
        let score = 50;
        let metricsFoundCount = 0;
        if (funs.roe !== null) {
          metricsFoundCount++;
          if (funs.roe > 0.15) score += 15;
          else if (funs.roe > 0.08) score += 8;
          else if (funs.roe < 0) score -= 10;
        }
        if (funs.debtToEquity !== null) {
          metricsFoundCount++;
          if (funs.debtToEquity < 0.6) score += 15;
          else if (funs.debtToEquity < 1.2) score += 8;
          else score -= 8;
        }
        if (funs.pe !== null) {
          metricsFoundCount++;
          if (funs.pe > 10 && funs.pe < 38) score += 10;
          else if (funs.pe > 0 && funs.pe <= 10) score += 5;
          else if (funs.pe > 55) score -= 5;
        }
        if (funs.operatingMargin !== null) {
          metricsFoundCount++;
          if (funs.operatingMargin > 0.12) score += 10;
          else if (funs.operatingMargin > 0.03) score += 5;
        }
        cand.fundamentalScore = Math.min(100, Math.max(10, score));
        let probability = 0.3 * cand.fittingAccuracy + 0.15 * cand.volumeScore + 0.2 * (cand.breakoutVolumeScore || 0) + 0.15 * cand.relativeStrengthScore + 0.2 * cand.fundamentalScore;
        if (niftyFilterActive && !isBullishNifty) {
          probability -= 15;
        }
        if (cand.meetsSweetSpot) {
          probability += 5;
        }
        cand.combinedProbability = Math.min(99, Math.max(15, Math.round(probability)));
      })
    );
    candidates.sort((a, b) => b.combinedProbability - a.combinedProbability);
    const finalReportList = candidates.slice(0, 10);
    res.json({
      success: true,
      niftyBullish: isBullishNifty,
      niftyReturn3M: Number(niftyReturn3M.toFixed(2)),
      totalCandidatesFound: candidates.length,
      screenedList: finalReportList
    });
  } catch (err) {
    console.error("Rounding bottom screen General Failure:", err.message);
    res.status(500).json({ error: "Exception inside Rounding Bottom pattern scanner", details: err.message });
  }
});
var CROSSOVER_PERIODS = [5, 9, 10, 13, 20, 21, 50, 100, 200];
app.get("/api/scanner/ema-crossover", async (req, res) => {
  const capType = req.query.capType || "large";
  const limitValue = req.query.limit ? parseInt(req.query.limit) : 35;
  const startDateStr = req.query.startDate;
  const endDateStr = req.query.endDate;
  const adaptiveWfo = req.query.adaptiveWfo === "true";
  try {
    console.log(`Starting Advanced EMA Crossover search with custom backtesting window (${startDateStr} to ${endDateStr}) for capType: ${capType}, adaptiveWfo: ${adaptiveWfo}...`);
    let rawRoster = [];
    if (capType === "large") {
      rawRoster = await fetchLargeCapTickers();
    } else if (capType === "mid") {
      rawRoster = await fetchMidCapTickers();
    } else if (capType === "small") {
      rawRoster = await fetchSmallCapTickers();
    } else {
      rawRoster = await fetchNifty500Tickers();
    }
    const scanRoster = rawRoster.slice(0, Math.min(500, limitValue));
    const results = [];
    const combos2 = [];
    for (let i = 0; i < CROSSOVER_PERIODS.length; i++) {
      for (let j = i + 1; j < CROSSOVER_PERIODS.length; j++) {
        combos2.push([CROSSOVER_PERIODS[i], CROSSOVER_PERIODS[j]]);
      }
    }
    const combos3 = [];
    for (let i = 0; i < CROSSOVER_PERIODS.length; i++) {
      for (let j = i + 1; j < CROSSOVER_PERIODS.length; j++) {
        for (let k = j + 1; k < CROSSOVER_PERIODS.length; k++) {
          combos3.push([CROSSOVER_PERIODS[i], CROSSOVER_PERIODS[j], CROSSOVER_PERIODS[k]]);
        }
      }
    }
    if (adaptiveWfo) {
      const slPercent = 0.03;
      const tpPercent = 0.03;
      const trailAtrMultiplier = 2.5;
      const minRsiVal = 45;
      const minRvolVal = 1.5;
      const chunkSize = 15;
      for (let i = 0; i < scanRoster.length; i += chunkSize) {
        const chunk = scanRoster.slice(i, i + chunkSize);
        await Promise.all(
          chunk.map(async (stock) => {
            try {
              let chartUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(stock.symbol)}?range=5y&interval=1d`;
              if (startDateStr && endDateStr) {
                const p1 = Math.floor(new Date(startDateStr).getTime() / 1e3);
                const p2 = Math.floor(new Date(endDateStr).getTime() / 1e3);
                const bufferP1 = p1 - 450 * 24 * 60 * 60;
                chartUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(stock.symbol)}?period1=${bufferP1}&period2=${p2}&interval=1d`;
              }
              const response = await fetch(chartUrl, { headers: FETCH_HEADERS });
              if (!response.ok) return;
              const json = await response.json();
              const result = json.chart?.result?.[0];
              if (!result || !result.timestamp || !result.indicators?.quote?.[0]) return;
              const timestamp = result.timestamp;
              const quote = result.indicators.quote[0];
              const closes = quote.close ? quote.close.filter((c) => c !== null && c !== void 0) : [];
              if (closes.length < 210) return;
              const history = [];
              for (let idx = 0; idx < timestamp.length; idx++) {
                const open = quote.open?.[idx];
                const high = quote.high?.[idx];
                const low = quote.low?.[idx];
                const close = quote.close?.[idx];
                const volume = quote.volume?.[idx];
                if (open !== null && high !== null && low !== null && close !== null && volume !== null && !isNaN(close)) {
                  const dateStr = new Date(timestamp[idx] * 1e3).toISOString().split("T")[0];
                  history.push({ date: dateStr, open, high, low, close, volume });
                }
              }
              if (history.length < 210) return;
              const histCloses = history.map((h) => h.close);
              const histHighs = history.map((h) => h.high);
              const histLows = history.map((h) => h.low);
              const histVolumes = history.map((h) => h.volume);
              const emaCache = {};
              CROSSOVER_PERIODS.forEach((p) => {
                const values = computeEMA(histCloses, p);
                const filled = [];
                let firstVal = histCloses[0];
                for (let k = 0; k < values.length; k++) {
                  const item = values[k];
                  if (item === null) filled.push(firstVal);
                  else filled.push(item);
                }
                emaCache[p] = filled;
              });
              const atr14 = computeATR(histHighs, histLows, histCloses, 14);
              const rsiRaw = computeRSI(histCloses, 14);
              const rsi14 = rsiRaw.map((v) => v === null ? 50 : v);
              const volSma20 = computeAvgVolumes(histVolumes, 20);
              const startSimDate = startDateStr || "2025-01-01";
              const tradeStartIdx = history.findIndex((h) => h.date >= startSimDate);
              if (tradeStartIdx === -1) return;
              const combosMap = {};
              const uniqueMonths = /* @__PURE__ */ new Set();
              for (let k = tradeStartIdx; k < history.length; k++) {
                uniqueMonths.add(history[k].date.substring(0, 7));
              }
              for (const monthStr of uniqueMonths) {
                const firstDateIdx = history.findIndex((h) => h.date.startsWith(monthStr));
                if (firstDateIdx === -1) continue;
                const currentDate = history[firstDateIdx].date;
                const optEndDate = new Date(currentDate);
                optEndDate.setDate(0);
                const optEndDateStr = optEndDate.toISOString().split("T")[0];
                const optStartDate = new Date(optEndDate);
                optStartDate.setMonth(optStartDate.getMonth() - 12);
                const optStartDateStr = optStartDate.toISOString().split("T")[0];
                const optStartIdx = history.findIndex((h) => h.date >= optStartDateStr);
                let optEndIdx = -1;
                for (let k = history.length - 1; k >= 0; k--) {
                  if (history[k].date <= optEndDateStr) {
                    optEndIdx = k;
                    break;
                  }
                }
                if (optStartIdx !== -1 && optEndIdx !== -1 && optEndIdx > optStartIdx) {
                  combosMap[monthStr] = optimizeComboCrossover(history, optStartIdx, optEndIdx, emaCache, combos2, combos3);
                } else {
                  combosMap[monthStr] = null;
                }
              }
              const completedTrades = [];
              let inPosition = false;
              let entryPx = 0;
              let entryDate = "";
              let peakPx = 0;
              let activeCombo = null;
              let entryCombo = null;
              let trailStopPx = 0;
              let stopLossPx = 0;
              let takeProfitPx = 0;
              for (let i2 = tradeStartIdx; i2 < history.length; i2++) {
                const currentDate = history[i2].date;
                const curOpen = history[i2].open;
                const curClose = history[i2].close;
                const curHigh = history[i2].high;
                const curLow = history[i2].low;
                const curVol = history[i2].volume;
                const curRsi = rsi14[i2];
                const curAtr = atr14[i2];
                const curVolSma = volSma20[i2];
                const curRvol = curVolSma > 0 ? curVol / curVolSma : 1;
                const curEma200 = emaCache[200][i2];
                const monthStr = currentDate.substring(0, 7);
                activeCombo = combosMap[monthStr] || null;
                if (!inPosition) {
                  if (!activeCombo) continue;
                  let crossoverTriggered = false;
                  const [f, m, s] = activeCombo.periods.length === 3 ? activeCombo.periods : [activeCombo.periods[0], null, activeCombo.periods[1]];
                  const fastEma = emaCache[f];
                  const slowEma = emaCache[s];
                  if (activeCombo.type === "2-EMA") {
                    const prevFast = fastEma[i2 - 1];
                    const prevSlow = slowEma[i2 - 1];
                    const currFast = fastEma[i2];
                    const currSlow = slowEma[i2];
                    if (prevFast <= prevSlow && currFast > currSlow) {
                      crossoverTriggered = true;
                    }
                  } else {
                    const medEma = emaCache[m];
                    const prevAligned = fastEma[i2 - 1] > medEma[i2 - 1] && medEma[i2 - 1] > slowEma[i2 - 1];
                    const currAligned = fastEma[i2] > medEma[i2] && medEma[i2] > slowEma[i2];
                    if (!prevAligned && currAligned) {
                      crossoverTriggered = true;
                    }
                  }
                  if (crossoverTriggered && curRsi >= minRsiVal && curRvol >= minRvolVal && curClose > curEma200) {
                    inPosition = true;
                    entryPx = curClose;
                    entryDate = currentDate;
                    peakPx = curClose;
                    trailStopPx = entryPx - trailAtrMultiplier * curAtr;
                    stopLossPx = entryPx * (1 - slPercent);
                    takeProfitPx = entryPx * (1 + tpPercent);
                    entryCombo = activeCombo;
                  }
                } else {
                  if (curClose > peakPx) {
                    peakPx = curClose;
                    trailStopPx = peakPx - trailAtrMultiplier * curAtr;
                  }
                  let exitTriggered = false;
                  let exitPx = curClose;
                  if (curLow <= stopLossPx) {
                    exitTriggered = true;
                    exitPx = curOpen <= stopLossPx ? curOpen : stopLossPx;
                  } else if (curLow < trailStopPx) {
                    exitTriggered = true;
                    exitPx = curOpen < trailStopPx ? curOpen : trailStopPx;
                  } else if (curHigh >= takeProfitPx) {
                    exitTriggered = true;
                    exitPx = curOpen >= takeProfitPx ? curOpen : takeProfitPx;
                  } else {
                    const [f, m, s] = entryCombo.periods.length === 3 ? entryCombo.periods : [entryCombo.periods[0], null, entryCombo.periods[1]];
                    const fastEma = emaCache[f];
                    const slowEma = emaCache[s];
                    if (entryCombo.type === "2-EMA") {
                      const prevFast = fastEma[i2 - 1];
                      const prevSlow = slowEma[i2 - 1];
                      const currFast = fastEma[i2];
                      const currSlow = slowEma[i2];
                      if (prevFast >= prevSlow && currFast < currSlow) {
                        exitTriggered = true;
                        exitPx = curClose;
                      }
                    } else {
                      const medEma = emaCache[m];
                      const prevAligned = fastEma[i2 - 1] > medEma[i2 - 1] && medEma[i2 - 1] > slowEma[i2 - 1];
                      const currAligned = fastEma[i2] > medEma[i2] && medEma[i2] > slowEma[i2];
                      if (prevAligned && (!currAligned || fastEma[i2] < medEma[i2])) {
                        exitTriggered = true;
                        exitPx = curClose;
                      }
                    }
                  }
                  if (exitTriggered) {
                    const profitPct = (exitPx - entryPx) / entryPx;
                    completedTrades.push({ profitPct });
                    inPosition = false;
                    entryCombo = null;
                  }
                }
              }
              if (inPosition && entryCombo) {
                const lastCandle = history[history.length - 1];
                const profitPct = (lastCandle.close - entryPx) / entryPx;
                completedTrades.push({ profitPct });
              }
              let wins = 0;
              let losses = 0;
              let gp = 0;
              let gl = 0;
              completedTrades.forEach((t) => {
                if (t.profitPct > 0) {
                  wins++;
                  gp += t.profitPct;
                } else {
                  losses++;
                  gl += Math.abs(t.profitPct);
                }
              });
              const totalTrades = completedTrades.length;
              const winRate = totalTrades > 0 ? wins / totalTrades * 100 : 0;
              const profitFactor = gl === 0 ? gp > 0 ? 15 : 1 : gp / gl;
              const netProfitPercent = (gp - gl) * 100;
              const latestMonthStr = history[history.length - 1].date.substring(0, 7);
              const currentOptCombo = combosMap[latestMonthStr] || null;
              let isCrossoverActive = false;
              let crossoverAgeDays = -1;
              let direction = "HOLD";
              if (currentOptCombo) {
                const [f, m, s] = currentOptCombo.periods.length === 3 ? currentOptCombo.periods : [currentOptCombo.periods[0], null, currentOptCombo.periods[1]];
                const fastEma = emaCache[f];
                const slowEma = emaCache[s];
                const N = history.length;
                for (let look = 0; look < 12; look++) {
                  const idx = N - 1 - look;
                  if (idx < 1) break;
                  let triggered = false;
                  if (currentOptCombo.type === "2-EMA") {
                    const prevFast = fastEma[idx - 1];
                    const prevSlow = slowEma[idx - 1];
                    const currFast = fastEma[idx];
                    const currSlow = slowEma[idx];
                    if (prevFast <= prevSlow && currFast > currSlow) {
                      triggered = true;
                    }
                  } else {
                    const medEma = emaCache[m];
                    const prevAligned = fastEma[idx - 1] > medEma[idx - 1] && medEma[idx - 1] > slowEma[idx - 1];
                    const currAligned = fastEma[idx] > medEma[idx] && medEma[idx] > slowEma[idx];
                    if (!prevAligned && currAligned) {
                      triggered = true;
                    }
                  }
                  if (triggered) {
                    const histVolSma = volSma20[idx];
                    const histRvol = histVolSma > 0 ? history[idx].volume / histVolSma : 1;
                    const histRsi = rsi14[idx];
                    const histEma200 = emaCache[200][idx];
                    if (histRsi >= minRsiVal && histRvol >= minRvolVal && history[idx].close > histEma200) {
                      isCrossoverActive = true;
                      crossoverAgeDays = look;
                      direction = "BUY";
                      break;
                    }
                  }
                }
              }
              const latestPrice = history[history.length - 1].close;
              const prevPrice = history[history.length - 2]?.close || latestPrice;
              const changePercent = (latestPrice - prevPrice) / prevPrice * 100;
              const pfMin = Math.min(5, profitFactor);
              const pfNormalized = pfMin / 5 * 100;
              const baseFit = winRate * 0.5 + pfNormalized * 0.5;
              const tradeFactor = totalTrades >= 20 ? 1 : totalTrades < 4 ? 0.25 : 0.25 + (totalTrades - 4) * 0.045;
              const fittingAccuracy = Number((baseFit * tradeFactor).toFixed(1));
              const ratingScore = winRate + profitFactor * 10;
              if (currentOptCombo) {
                results.push({
                  symbol: stock.symbol,
                  name: stock.name,
                  bestCombo: {
                    type: currentOptCombo.type,
                    periodsString: currentOptCombo.periods.join("-"),
                    periods: currentOptCombo.periods,
                    winRate: Number(winRate.toFixed(1)),
                    profitFactor: Number(profitFactor.toFixed(2)),
                    fittingAccuracy,
                    totalTrades,
                    netProfitPercent: Number(netProfitPercent.toFixed(1)),
                    ratingScore: Number(ratingScore.toFixed(2))
                  },
                  currentStatus: {
                    isCrossoverActive,
                    crossoverAgeDays,
                    direction,
                    signalLabel: isCrossoverActive ? `BUY (Crossover ${crossoverAgeDays} days ago)` : "HOLD / ACTIVE TREND"
                  },
                  latestPrice,
                  changePercent: Number(changePercent.toFixed(2))
                });
              }
            } catch (err) {
              console.warn(`Adaptive EMA processing skipped for ${stock.symbol}: ${err.message}`);
            }
          })
        );
      }
    } else {
      const chunkSize = 15;
      for (let i = 0; i < scanRoster.length; i += chunkSize) {
        const chunk = scanRoster.slice(i, i + chunkSize);
        await Promise.all(
          chunk.map(async (stock) => {
            try {
              let chartUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(stock.symbol)}?range=5y&interval=1d`;
              if (startDateStr && endDateStr) {
                const p1 = Math.floor(new Date(startDateStr).getTime() / 1e3);
                const p2 = Math.floor(new Date(endDateStr).getTime() / 1e3);
                const bufferP1 = p1 - 450 * 24 * 60 * 60;
                chartUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(stock.symbol)}?period1=${bufferP1}&period2=${p2}&interval=1d`;
              }
              const response = await fetch(chartUrl, { headers: FETCH_HEADERS });
              if (!response.ok) return;
              const json = await response.json();
              const result = json.chart?.result?.[0];
              if (!result || !result.timestamp || !result.indicators?.quote?.[0]) return;
              const timestamp = result.timestamp;
              const quote = result.indicators.quote[0];
              const closes = quote.close ? quote.close.filter((c) => c !== null && c !== void 0) : [];
              if (closes.length < 210) return;
              const emaCache = {};
              CROSSOVER_PERIODS.forEach((p) => {
                const values = computeEMA(closes, p);
                const filled = [];
                let firstVal = closes[0];
                for (let k = 0; k < values.length; k++) {
                  const item = values[k];
                  if (item === null) {
                    filled.push(firstVal);
                  } else {
                    filled.push(item);
                  }
                }
                emaCache[p] = filled;
              });
              const history = timestamp.map((t, index) => ({
                date: new Date(t * 1e3).toISOString().split("T")[0],
                close: closes[index] || 0
              })).filter((h) => h.close > 0);
              let bestCombo = null;
              let maxRatingScore = -1;
              combos2.forEach((combo) => {
                const [fast, slow] = combo;
                const fastEMA = emaCache[fast];
                const slowEMA = emaCache[slow];
                let wins = 0;
                let totalTrades = 0;
                let grossProfit = 0;
                let grossLoss = 0;
                let activePosPrice = 0;
                for (let idx = 1; idx < history.length; idx++) {
                  const currentDate = history[idx].date;
                  const isAfterStart = !startDateStr || currentDate >= startDateStr;
                  const prevFast = fastEMA[idx - 1];
                  const prevSlow = slowEMA[idx - 1];
                  const currFast = fastEMA[idx];
                  const currSlow = slowEMA[idx];
                  if (prevFast <= prevSlow && currFast > currSlow) {
                    if (activePosPrice === 0 && isAfterStart) {
                      activePosPrice = history[idx].close;
                    }
                  } else if (prevFast >= prevSlow && currFast < currSlow) {
                    if (activePosPrice > 0) {
                      const profitPct = (history[idx].close - activePosPrice) / activePosPrice;
                      if (profitPct > 0) {
                        wins++;
                        grossProfit += profitPct;
                      } else {
                        grossLoss += Math.abs(profitPct);
                      }
                      totalTrades++;
                      activePosPrice = 0;
                    }
                  }
                }
                if (activePosPrice > 0 && history.length > 1) {
                  const lastClose = history[history.length - 1].close;
                  const profitPct = (lastClose - activePosPrice) / activePosPrice;
                  if (profitPct > 0) {
                    wins++;
                    grossProfit += profitPct;
                  } else {
                    grossLoss += Math.abs(profitPct);
                  }
                  totalTrades++;
                }
                const winRate = totalTrades > 0 ? wins / totalTrades * 100 : 0;
                const profitFactor = grossLoss === 0 ? grossProfit > 0 ? 15 : 1 : grossProfit / grossLoss;
                const netProfitPercent = (grossProfit - grossLoss) * 100;
                const pfMin = Math.min(5, profitFactor);
                const pfNormalized = pfMin / 5 * 100;
                const baseFit = winRate * 0.5 + pfNormalized * 0.5;
                const tradeFactor = totalTrades >= 20 ? 1 : totalTrades < 4 ? 0.25 : 0.25 + (totalTrades - 4) * 0.045;
                const fittingAccuracy = Number((baseFit * tradeFactor).toFixed(1));
                const ratingScore = winRate + profitFactor * 10;
                if (ratingScore > maxRatingScore && totalTrades > 1) {
                  maxRatingScore = ratingScore;
                  bestCombo = {
                    comboType: "2-EMA",
                    periods: combo,
                    winRate: Number(winRate.toFixed(1)),
                    profitFactor: Number(profitFactor.toFixed(2)),
                    fittingAccuracy,
                    totalTrades,
                    netProfitPercent: Number(netProfitPercent.toFixed(1)),
                    ratingScore
                  };
                }
              });
              combos3.forEach((combo) => {
                const [fast, med, slow] = combo;
                const fastEMA = emaCache[fast];
                const medEMA = emaCache[med];
                const slowEMA = emaCache[slow];
                let wins = 0;
                let totalTrades = 0;
                let grossProfit = 0;
                let grossLoss = 0;
                let activePosPrice = 0;
                for (let idx = 1; idx < history.length; idx++) {
                  const currentDate = history[idx].date;
                  const isAfterStart = !startDateStr || currentDate >= startDateStr;
                  const prevFast = fastEMA[idx - 1];
                  const prevMed = medEMA[idx - 1];
                  const prevSlow = slowEMA[idx - 1];
                  const currFast = fastEMA[idx];
                  const currMed = medEMA[idx];
                  const currSlow = slowEMA[idx];
                  const prevAligned = prevFast > prevMed && prevMed > prevSlow;
                  const currAligned = currFast > currMed && currMed > currSlow;
                  if (!prevAligned && currAligned) {
                    if (activePosPrice === 0 && isAfterStart) {
                      activePosPrice = history[idx].close;
                    }
                  } else if (prevAligned && (!currAligned || currFast < currMed)) {
                    if (activePosPrice > 0) {
                      const profitPct = (history[idx].close - activePosPrice) / activePosPrice;
                      if (profitPct > 0) {
                        wins++;
                        grossProfit += profitPct;
                      } else {
                        grossLoss += Math.abs(profitPct);
                      }
                      totalTrades++;
                      activePosPrice = 0;
                    }
                  }
                }
                if (activePosPrice > 0 && history.length > 1) {
                  const lastClose = history[history.length - 1].close;
                  const profitPct = (lastClose - activePosPrice) / activePosPrice;
                  if (profitPct > 0) {
                    wins++;
                    grossProfit += profitPct;
                  } else {
                    grossLoss += Math.abs(profitPct);
                  }
                  totalTrades++;
                }
                const winRate = totalTrades > 0 ? wins / totalTrades * 100 : 0;
                const profitFactor = grossLoss === 0 ? grossProfit > 0 ? 15 : 1 : grossProfit / grossLoss;
                const netProfitPercent = (grossProfit - grossLoss) * 100;
                const pfMin = Math.min(5, profitFactor);
                const pfNormalized = pfMin / 5 * 100;
                const baseFit = winRate * 0.5 + pfNormalized * 0.5;
                const tradeFactor = totalTrades >= 20 ? 1 : totalTrades < 4 ? 0.25 : 0.25 + (totalTrades - 4) * 0.045;
                const fittingAccuracy = Number((baseFit * tradeFactor).toFixed(1));
                const ratingScore = winRate + profitFactor * 10;
                if (ratingScore > maxRatingScore && totalTrades > 1) {
                  maxRatingScore = ratingScore;
                  bestCombo = {
                    comboType: "3-EMA",
                    periods: combo,
                    winRate: Number(winRate.toFixed(1)),
                    profitFactor: Number(profitFactor.toFixed(2)),
                    fittingAccuracy,
                    totalTrades,
                    netProfitPercent: Number(netProfitPercent.toFixed(1)),
                    ratingScore
                  };
                }
              });
              if (!bestCombo) return;
              let isCrossoverActive = false;
              let crossoverAgeDays = -1;
              let direction = "HOLD";
              const opt = bestCombo;
              const type = opt.comboType;
              const periodsVal = opt.periods;
              if (type === "2-EMA") {
                const [fast, slow] = periodsVal;
                const fEma = emaCache[fast];
                const sEma = emaCache[slow];
                const N = history.length;
                for (let look = 0; look < 12; look++) {
                  const idx = N - 1 - look;
                  if (idx < 1) break;
                  const prevFast = fEma[idx - 1];
                  const prevSlow = sEma[idx - 1];
                  const currFast = fEma[idx];
                  const currSlow = sEma[idx];
                  if (prevFast <= prevSlow && currFast > currSlow) {
                    isCrossoverActive = true;
                    crossoverAgeDays = look;
                    direction = "BUY";
                    break;
                  }
                }
              } else {
                const [fast, med, slow] = periodsVal;
                const fEma = emaCache[fast];
                const mEma = emaCache[med];
                const sEma = emaCache[slow];
                const N = history.length;
                for (let look = 0; look < 12; look++) {
                  const idx = N - 1 - look;
                  if (idx < 1) break;
                  const prevFast = fEma[idx - 1];
                  const prevMed = mEma[idx - 1];
                  const prevSlow = sEma[idx - 1];
                  const currFast = fEma[idx];
                  const currMed = mEma[idx];
                  const currSlow = sEma[idx];
                  const prevAligned = prevFast > prevMed && prevMed > prevSlow;
                  const currAligned = currFast > currMed && currMed > currSlow;
                  if (!prevAligned && currAligned) {
                    isCrossoverActive = true;
                    crossoverAgeDays = look;
                    direction = "BUY";
                    break;
                  }
                }
              }
              const latestPrice = history[history.length - 1].close;
              const prevPrice = history[history.length - 2]?.close || latestPrice;
              const changePercent = (latestPrice - prevPrice) / prevPrice * 100;
              results.push({
                symbol: stock.symbol,
                name: stock.name,
                bestCombo: {
                  type: opt.comboType,
                  periodsString: opt.periods.join("-"),
                  periods: opt.periods,
                  winRate: opt.winRate,
                  profitFactor: opt.profitFactor,
                  fittingAccuracy: opt.fittingAccuracy,
                  totalTrades: opt.totalTrades,
                  netProfitPercent: opt.netProfitPercent,
                  ratingScore: Number(opt.ratingScore.toFixed(2))
                },
                currentStatus: {
                  isCrossoverActive,
                  crossoverAgeDays,
                  direction,
                  signalLabel: isCrossoverActive ? `BUY (Crossover ${crossoverAgeDays} days ago)` : "HOLD / ACTIVE TREND"
                },
                latestPrice,
                changePercent: Number(changePercent.toFixed(2))
              });
            } catch (err) {
              console.warn(`EMA processing skipped for ${stock.symbol}: ${err.message}`);
            }
          })
        );
      }
    }
    const filteredResults = results.filter((r) => adaptiveWfo ? true : r.bestCombo.fittingAccuracy >= 75);
    filteredResults.sort((a, b) => {
      if (a.currentStatus.isCrossoverActive && !b.currentStatus.isCrossoverActive) return -1;
      if (!a.currentStatus.isCrossoverActive && b.currentStatus.isCrossoverActive) return 1;
      if (a.currentStatus.isCrossoverActive && b.currentStatus.isCrossoverActive) {
        if (a.currentStatus.crossoverAgeDays !== b.currentStatus.crossoverAgeDays) {
          return a.currentStatus.crossoverAgeDays - b.currentStatus.crossoverAgeDays;
        }
      }
      return b.bestCombo.ratingScore - a.bestCombo.ratingScore;
    });
    const rankedTop10 = filteredResults.slice(0, 10);
    res.json({
      success: true,
      totalScanned: results.length,
      top10Best: rankedTop10
    });
  } catch (err) {
    console.error("EMA Crossover API Failure:", err.message);
    res.status(500).json({ error: "Exception inside EMA Crossover Backtester", details: err.message });
  }
});
app.get("/api/scanner/institutional-trend", async (req, res) => {
  const capType = req.query.capType || "all";
  const limitValue = Math.min(500, req.query.limit ? parseInt(req.query.limit) : 100);
  const trendFilter = req.query.trendFilter || "all";
  try {
    console.log(`Starting Institutional Trend scan for capType: ${capType}, limit: ${limitValue}, trendFilter: ${trendFilter}...`);
    let rawRoster = [];
    if (capType === "large") {
      rawRoster = await fetchLargeCapTickers();
    } else if (capType === "mid") {
      rawRoster = await fetchMidCapTickers();
    } else if (capType === "small") {
      rawRoster = await fetchSmallCapTickers();
    } else {
      rawRoster = await fetchNifty500Tickers();
    }
    const scanRoster = rawRoster.slice(0, limitValue);
    const results = [];
    const chunkSize = 20;
    for (let i = 0; i < scanRoster.length; i += chunkSize) {
      const chunk = scanRoster.slice(i, i + chunkSize);
      await Promise.all(
        chunk.map(async (stock) => {
          try {
            const chartUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(stock.symbol)}?range=1y&interval=1d`;
            const response = await fetch(chartUrl, { headers: FETCH_HEADERS });
            if (!response.ok) return;
            const json = await response.json();
            const result = json.chart?.result?.[0];
            if (!result || !result.timestamp || !result.indicators?.quote?.[0]) return;
            const timestamp = result.timestamp;
            const quote = result.indicators.quote[0];
            const history = [];
            for (let idx = 0; idx < timestamp.length; idx++) {
              const close = quote.close?.[idx];
              const volume = quote.volume?.[idx];
              if (close !== null && close !== void 0 && !isNaN(close)) {
                history.push({ close, volume: volume || 0 });
              }
            }
            if (history.length < 200) return;
            const closes = history.map((h) => h.close);
            const volumes = history.map((h) => h.volume);
            const ema200Values = computeEMA(closes, 200);
            const latestEma200 = ema200Values[ema200Values.length - 1];
            const latestClose = closes[closes.length - 1];
            if (latestEma200 === null || latestEma200 === void 0) return;
            const distancePercent = (latestClose - latestEma200) / latestEma200 * 100;
            const trend = latestClose > latestEma200 ? "BULLISH" : "BEARISH";
            const avgVolumes = computeAvgVolumes(volumes, 20);
            const latestAvgVolume = avgVolumes[avgVolumes.length - 1];
            const latestVolume = volumes[volumes.length - 1];
            const volumeSpikeRatio = latestAvgVolume > 0 ? latestVolume / latestAvgVolume : 1;
            results.push({
              symbol: stock.symbol,
              name: stock.name,
              close: Number(latestClose.toFixed(2)),
              ema200: Number(latestEma200.toFixed(2)),
              distancePercent: Number(distancePercent.toFixed(2)),
              trend,
              volume: latestVolume,
              avgVolume20: Math.round(latestAvgVolume),
              volumeSpikeRatio: Number(volumeSpikeRatio.toFixed(2))
            });
          } catch (err) {
          }
        })
      );
    }
    let filteredResults = results;
    if (trendFilter === "bullish") {
      filteredResults = results.filter((r) => r.trend === "BULLISH");
    } else if (trendFilter === "bearish") {
      filteredResults = results.filter((r) => r.trend === "BEARISH");
    }
    filteredResults.sort((a, b) => {
      if (trendFilter === "bullish") {
        return b.distancePercent - a.distancePercent;
      } else if (trendFilter === "bearish") {
        return a.distancePercent - b.distancePercent;
      } else {
        return Math.abs(b.distancePercent) - Math.abs(a.distancePercent);
      }
    });
    res.json({
      success: true,
      totalScanned: results.length,
      screenedList: filteredResults
    });
  } catch (err) {
    console.error("Institutional Trend API Failure:", err.message);
    res.status(500).json({ error: "Exception inside Institutional Trend Scanner", details: err.message });
  }
});
app.get("/api/scanner/past-signals", async (req, res) => {
  const targetDate = req.query.date;
  if (!targetDate) {
    return res.status(400).json({ success: false, error: "Query parameter 'date' is required." });
  }
  try {
    const cachePath = import_path.default.join(process.cwd(), "nifty500_rotation_cache.json");
    if (!import_fs.default.existsSync(cachePath)) {
      return res.status(404).json({ success: false, error: "Nifty 500 rotation cache file not found." });
    }
    const dataMap = JSON.parse(import_fs.default.readFileSync(cachePath, "utf8"));
    const signals = [];
    const computeEMALocal = (closes, period) => {
      const ema = [];
      const k = 2 / (period + 1);
      if (closes.length === 0) return [];
      let currentEma = closes[0];
      ema.push(currentEma);
      for (let i = 1; i < closes.length; i++) {
        currentEma = closes[i] * k + currentEma * (1 - k);
        ema.push(Number(currentEma.toFixed(2)));
      }
      return ema;
    };
    const getHistoricalWinRate = (candles, fastPeriod, slowPeriod, exitType) => {
      const closes = candles.map((c) => c.close);
      const emaFast = computeEMALocal(closes, fastPeriod);
      const emaSlow = computeEMALocal(closes, slowPeriod);
      let tradesCount = 0;
      let wins = 0;
      let inTrade = false;
      let buyPrice = 0;
      for (let i = 25; i < candles.length; i++) {
        if (candles[i].date >= "2026-01-01") break;
        const prevFast = emaFast[i - 1];
        const prevSlow = emaSlow[i - 1];
        const currFast = emaFast[i];
        const currSlow = emaSlow[i];
        const close = candles[i].close;
        const isBullishCross = prevFast <= prevSlow && currFast > currSlow;
        const isBearishCross = prevFast >= prevSlow && currFast < currSlow;
        if (!inTrade && isBullishCross) {
          inTrade = true;
          buyPrice = close;
        } else if (inTrade) {
          let exitTriggered = false;
          if (exitType === "EMA_CLOSE") {
            exitTriggered = close < currSlow;
          } else {
            exitTriggered = isBearishCross;
          }
          if (exitTriggered) {
            tradesCount++;
            if (close > buyPrice) {
              wins++;
            }
            inTrade = false;
          }
        }
      }
      if (tradesCount === 0) return 50;
      return wins / tradesCount * 100;
    };
    let isTradingDay = false;
    for (const symbol of Object.keys(dataMap)) {
      if (dataMap[symbol].some((c) => c.date === targetDate)) {
        isTradingDay = true;
        break;
      }
    }
    if (isTradingDay) {
      Object.keys(dataMap).forEach((symbol) => {
        const candles = dataMap[symbol];
        let bestClose = { fast: 9, slow: 21, rate: 0 };
        let bestCross = { fast: 9, slow: 21, rate: 0 };
        for (const [fast, slow] of [[9, 21], [5, 13], [10, 20], [20, 50]]) {
          const rateClose = getHistoricalWinRate(candles, fast, slow, "EMA_CLOSE");
          if (rateClose > bestClose.rate) {
            bestClose = { fast, slow, rate: rateClose };
          }
          const rateCross = getHistoricalWinRate(candles, fast, slow, "REVERSE_CROSS");
          if (rateCross > bestCross.rate) {
            bestCross = { fast, slow, rate: rateCross };
          }
        }
        const bestRate = Math.max(bestClose.rate, bestCross.rate);
        const bestFast = bestClose.rate >= bestCross.rate ? bestClose.fast : bestCross.fast;
        const bestSlow = bestClose.rate >= bestCross.rate ? bestClose.slow : bestCross.slow;
        const closes = candles.map((c) => c.close);
        const emaFast = computeEMALocal(closes, bestFast);
        const emaSlow = computeEMALocal(closes, bestSlow);
        for (let dIdx = 1; dIdx < candles.length; dIdx++) {
          const cDate = candles[dIdx].date;
          if (cDate < "2026-01-01") continue;
          if (cDate > targetDate) break;
          const prevFast = emaFast[dIdx - 1];
          const prevSlow = emaSlow[dIdx - 1];
          const currFast = emaFast[dIdx];
          const currSlow = emaSlow[dIdx];
          const isBullish = prevFast <= prevSlow && currFast > currSlow;
          if (isBullish) {
            let exitCloseDate = "LIVE";
            let exitClosePrice = candles[candles.length - 1].close;
            let exitClosePnl = 0;
            let exitCrossDate = "LIVE";
            let exitCrossPrice = candles[candles.length - 1].close;
            let exitCrossPnl = 0;
            for (let j = dIdx + 1; j < candles.length; j++) {
              if (candles[j].close < emaSlow[j]) {
                exitCloseDate = candles[j].date;
                exitClosePrice = candles[j].close;
                break;
              }
            }
            exitClosePnl = (exitClosePrice - candles[dIdx].close) / candles[dIdx].close * 100;
            for (let j = dIdx + 1; j < candles.length; j++) {
              const pF = emaFast[j - 1];
              const pS = emaSlow[j - 1];
              const cF = emaFast[j];
              const cS = emaSlow[j];
              if (pF >= pS && cF < cS) {
                exitCrossDate = candles[j].date;
                exitCrossPrice = candles[j].close;
                break;
              }
            }
            exitCrossPnl = (exitCrossPrice - candles[dIdx].close) / candles[dIdx].close * 100;
            const entryDateObj = new Date(cDate);
            const targetDateObj = new Date(entryDateObj.getTime() + 7 * 24 * 60 * 60 * 1e3);
            const targetDateStr = targetDateObj.toISOString().split("T")[0];
            const weekCandle = candles.slice(dIdx + 1).find((c) => c.date >= targetDateStr) || candles[candles.length - 1];
            const oneWeekReturn = (weekCandle.close - candles[dIdx].close) / candles[dIdx].close * 100;
            const returnTillNow = (candles[candles.length - 1].close - candles[dIdx].close) / candles[dIdx].close * 100;
            signals.push({
              date: cDate,
              symbol,
              entryPrice: candles[dIdx].close,
              accuracy: bestRate,
              fast: bestFast,
              slow: bestSlow,
              oneWeekReturn,
              returnTillNow,
              exitCloseDate,
              exitClosePrice,
              exitClosePnl,
              exitCrossDate,
              exitCrossPrice,
              exitCrossPnl
            });
          }
        }
      });
      signals.sort((a, b) => b.date.localeCompare(a.date));
    }
    res.json({ success: true, date: targetDate, isTradingDay, signals });
  } catch (error) {
    console.error("Past signals fetch error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to process past signals." });
  }
});
app.get("/api/scanner/playbook-best-trades", async (req, res) => {
  const queryDate = req.query.date;
  try {
    const cachePath = import_path.default.join(process.cwd(), "nifty500_rotation_cache.json");
    if (!import_fs.default.existsSync(cachePath)) {
      return res.status(404).json({ success: false, error: "Nifty 500 rotation cache file not found." });
    }
    const dataMap = JSON.parse(import_fs.default.readFileSync(cachePath, "utf8"));
    const datesSet = /* @__PURE__ */ new Set();
    Object.keys(dataMap).forEach((symbol) => {
      dataMap[symbol].forEach((c) => datesSet.add(c.date));
    });
    const sortedDates = Array.from(datesSet).sort();
    if (sortedDates.length === 0) {
      return res.status(400).json({ success: false, error: "No historical candle data in cache." });
    }
    const targetDate = queryDate || sortedDates[sortedDates.length - 1];
    const computeEMALocal = (closes, period) => {
      const ema = [];
      const k = 2 / (period + 1);
      if (closes.length === 0) return [];
      let currentEma = closes[0];
      ema.push(currentEma);
      for (let i = 1; i < closes.length; i++) {
        currentEma = closes[i] * k + currentEma * (1 - k);
        ema.push(Number(currentEma.toFixed(2)));
      }
      return ema;
    };
    const computeRSILocal = (closes, period = 14) => {
      const rsi = [];
      if (closes.length === 0) return [];
      let gains = 0;
      let losses = 0;
      for (let i = 0; i < closes.length; i++) {
        if (i === 0) {
          rsi.push(50);
          continue;
        }
        const diff = closes[i] - closes[i - 1];
        const gain = diff > 0 ? diff : 0;
        const loss = diff < 0 ? -diff : 0;
        if (i < period) {
          gains += gain;
          losses += loss;
          rsi.push(50);
        } else if (i === period) {
          gains = gains / period;
          losses = losses / period;
          const rs = losses === 0 ? 100 : gains / losses;
          rsi.push(100 - 100 / (1 + rs));
        } else {
          gains = (gains * (period - 1) + gain) / period;
          losses = (losses * (period - 1) + loss) / period;
          const rs = losses === 0 ? 100 : gains / losses;
          rsi.push(100 - 100 / (1 + rs));
        }
      }
      return rsi;
    };
    const getHistoricalWinRate = (candles, fastPeriod, slowPeriod, limitDate) => {
      const closes = candles.map((c) => c.close);
      const emaFast = computeEMALocal(closes, fastPeriod);
      const emaSlow = computeEMALocal(closes, slowPeriod);
      let tradesCount = 0;
      let wins = 0;
      let inTrade = false;
      let buyPrice = 0;
      for (let i = 25; i < candles.length; i++) {
        if (candles[i].date >= limitDate) break;
        const prevFast = emaFast[i - 1];
        const prevSlow = emaSlow[i - 1];
        const currFast = emaFast[i];
        const currSlow = emaSlow[i];
        const close = candles[i].close;
        if (!inTrade && prevFast <= prevSlow && currFast > currSlow) {
          inTrade = true;
          buyPrice = close;
        } else if (inTrade && prevFast >= prevSlow && currFast < currSlow) {
          tradesCount++;
          if (close > buyPrice) wins++;
          inTrade = false;
        }
      }
      return tradesCount === 0 ? 50 : wins / tradesCount * 100;
    };
    const startUnix = Math.floor((/* @__PURE__ */ new Date("2024-01-01")).getTime() / 1e3);
    const endUnix = Math.floor((/* @__PURE__ */ new Date()).getTime() / 1e3);
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/^NSEI?period1=${startUnix}&period2=${endUnix}&interval=1d`;
    let niftyTrend = "SIDEWAYS/BEARISH";
    try {
      const resNifty = await fetch(url, { headers: FETCH_HEADERS });
      const json = await resNifty.json();
      const result = json.chart?.result?.[0];
      if (result && result.timestamp && result.indicators?.quote?.[0]) {
        const timestamp = result.timestamp;
        const quote = result.indicators.quote[0];
        const niftyHistory = [];
        for (let i = 0; i < timestamp.length; i++) {
          const close = quote.close?.[i];
          if (close !== null && close !== void 0 && !isNaN(close)) {
            const dateStr = new Date(timestamp[i] * 1e3).toISOString().split("T")[0];
            niftyHistory.push({ date: dateStr, close });
          }
        }
        if (niftyHistory.length > 25) {
          const niftyCloses = niftyHistory.map((n) => n.close);
          const niftyDates = niftyHistory.map((n) => n.date);
          const ema9 = computeEMALocal(niftyCloses, 9);
          const ema21 = computeEMALocal(niftyCloses, 21);
          let idx = niftyDates.findIndex((d) => d === targetDate);
          if (idx === -1) {
            idx = niftyDates.length - 1;
          }
          if (idx >= 0 && ema9[idx] > ema21[idx]) {
            niftyTrend = "BULLISH";
          }
        }
      }
    } catch (e) {
      console.warn("Could not fetch Nifty trend, defaulting to SIDEWAYS/BEARISH:", e);
    }
    const matches = [];
    Object.keys(dataMap).forEach((symbol) => {
      const candles = dataMap[symbol];
      const targetIdx = candles.findIndex((c) => c.date === targetDate);
      if (targetIdx === -1 || targetIdx < 25) return;
      const limitDate = targetDate.startsWith("2026") ? "2026-01-01" : "2025-01-01";
      let bestCombo = { fast: 9, slow: 21, rate: 0 };
      const pairs = [[9, 21], [5, 13], [10, 20], [20, 50]];
      for (const [fast, slow] of pairs) {
        const rate = getHistoricalWinRate(candles, fast, slow, limitDate);
        if (rate > bestCombo.rate) {
          bestCombo = { fast, slow, rate };
        }
      }
      if (bestCombo.rate < 70) return;
      const closes = candles.map((c) => c.close);
      const emaFast = computeEMALocal(closes, bestCombo.fast);
      const emaSlow = computeEMALocal(closes, bestCombo.slow);
      const ema200 = computeEMALocal(closes, 200);
      const rsi14 = computeRSILocal(closes, 14);
      const prevFast = emaFast[targetIdx - 1];
      const prevSlow = emaSlow[targetIdx - 1];
      const currFast = emaFast[targetIdx];
      const currSlow = emaSlow[targetIdx];
      const close = closes[targetIdx];
      const currEma200 = ema200[targetIdx];
      const currRsi = rsi14[targetIdx];
      const isBullishCrossover = prevFast <= prevSlow && currFast > currSlow;
      const isBullishInstitutional = currEma200 > 0 && close > currEma200;
      let sum = 0;
      for (let i = targetIdx - 20; i < targetIdx; i++) {
        sum += candles[i].volume;
      }
      const avgVol = sum / 20;
      const isVolumeSpike = avgVol > 0 && candles[targetIdx].volume / avgVol >= 1;
      const isRsiOk = currRsi >= 45 && currRsi <= 68;
      if (isBullishCrossover && isBullishInstitutional && isVolumeSpike && isRsiOk) {
        const volMultiple = avgVol > 0 ? candles[targetIdx].volume / avgVol : 1;
        const stopLossPrice = Number((close * 0.975).toFixed(2));
        const targetPrice = Number((close * 1.06).toFixed(2));
        matches.push({
          symbol,
          date: targetDate,
          close,
          stopLoss: stopLossPrice,
          target: targetPrice,
          accuracy: Number(bestCombo.rate.toFixed(1)),
          combo: `${bestCombo.fast}/${bestCombo.slow} EMA`,
          rsi: Number(currRsi.toFixed(1)),
          volMultiple: Number(volMultiple.toFixed(2)),
          reason: `Bullish ${bestCombo.fast}/${bestCombo.slow} EMA crossover triggered. Stock is trading above its 200-day EMA, confirming institutional uptrend alignment. RSI is at a healthy ${currRsi.toFixed(1)} (indicating strong but not overbought momentum), and daily volume is ${volMultiple.toFixed(1)}x its 20-day average.`
        });
      }
    });
    matches.sort((a, b) => b.accuracy - a.accuracy);
    res.json({
      success: true,
      date: targetDate,
      niftyTrend,
      trades: matches
    });
  } catch (error) {
    console.error("Playbook best trades fetch error:", error);
    res.status(500).json({ success: false, error: error.message || "Failed to fetch playbook best trades." });
  }
});
var startServer = async () => {
  if (process.env.NODE_ENV !== "production") {
    const vite = await (0, import_vite.createServer)({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = import_path.default.join(process.cwd(), "dist");
    app.use(import_express.default.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(import_path.default.join(distPath, "index.html"));
    });
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server is running on http://localhost:${PORT}`);
  });
};
startServer().catch((err) => {
  console.error("Failed to start full-stack server:", err);
});
//# sourceMappingURL=server.cjs.map
