import React, { useState, useEffect, useMemo } from "react";
import { 
  TrendingUp, 
  TrendingDown, 
  Search, 
  Download, 
  RefreshCw, 
  Calendar, 
  ArrowUpRight, 
  DollarSign, 
  Activity, 
  BarChart3, 
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
  Calculator,
  Briefcase,
  AlertCircle,
  Play,
  Check,
  Zap,
  Target,
  History
} from "lucide-react";
import {
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Bar,
  ComposedChart,
  Line,
  Area,
  Legend,
  ReferenceLine
} from "recharts";
import { motion, AnimatePresence } from "motion/react";

// Types corresponding to server output
interface StockDataPoint {
  timestamp: number;
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  sma20?: number | null;
  ema20?: number | null;
  sma50?: number | null;
  rsi?: number | null;
  rbParabola?: number | null;
  isPatternRegion?: boolean;
  ema200?: number | null;
}

interface BacktestTrade {
  type: string;
  entryDate: string;
  entryPrice: number;
  exitDate: string;
  exitPrice: number;
  profitPercent: number;
  profitAmount: number;
  capitalAfter: number;
}

interface BacktestResult {
  fast: number;
  slow: number;
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  winRate: number;
  profitFactor: number;
  finalCapital: number;
  netProfitPercent: number;
  totalProfitInRupees: number;
  trades: BacktestTrade[];
}

interface StockMeta {
  symbol: string;
  currency: string;
  exchangeName: string;
  regularMarketPrice: number;
  chartPreviousClose: number;
  exchangeTimezoneName: string;
}

interface StockItem {
  symbol: string;
  name: string;
  exchange: string;
  type?: string;
}

interface MarketIndex {
  symbol: string;
  fullName: string;
  price: number;
  prevClose: number;
  change: number;
  changePct: number;
}

// Resilient wrapper for fetch to prevent issues with cold starts or temporary API rate limits
const robustFetch = async (url: string, options?: RequestInit, retries = 3, delay = 1000): Promise<Response> => {
  for (let i = 0; i < retries; i++) {
    try {
      const response = await fetch(url, options);
      if (response.ok || (response.status < 500 && response.status !== 404)) {
        return response;
      }
      console.warn(`Fetch returned status ${response.status} for ${url}, retrying... (attempt ${i + 1}/${retries})`);
    } catch (err) {
      console.warn(`Fetch threw error: ${err} for ${url}, retrying... (attempt ${i + 1}/${retries})`);
    }
    await new Promise(resolve => setTimeout(resolve, delay * (i + 1)));
  }
  return fetch(url, options);
};

// Client side parabolic fitting for high-fidelity interactive overlays
function fitParabolicCurveClient(prices: number[]): { a: number; b: number; c: number; vertexIndex: number } {
  const n = prices.length;
  if (n < 15) return { a: 0, b: 0, c: 0, vertexIndex: 0 };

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

  // System of Equations solved using Cramer's Rule
  const det = sumX4 * (sumX2 * n - sumX * sumX) - sumX3 * (sumX3 * n - sumX2 * sumX) + sumX2 * (sumX3 * sumX - sumX2 * sumX2);

  if (Math.abs(det) < 1e-6) {
    return { a: 0, b: 0, c: 0, vertexIndex: 0 };
  }

  const detA = sumX2Y * (sumX2 * n - sumX * sumX) - sumX3 * (sumXY * n - sumY * sumX) + sumX2 * (sumXY * sumX - sumY * sumX2);
  const detB = sumX4 * (sumXY * n - sumY * sumX) - sumX2Y * (sumX3 * n - sumX2 * sumX) + sumX2 * (sumX3 * sumY - sumX2 * sumXY);
  const detC = sumX4 * (sumX2 * sumY - sumX * sumXY) - sumX3 * (sumX3 * sumY - sumX2 * sumXY) + sumX2Y * (sumX3 * sumX - sumX2 * sumX2); // Safe fix for reference variables

  const a = detA / det;
  const b = detB / det;
  const c = detC / det;

  const vertexIndex = a !== 0 ? -b / (2 * a) : 0;

  return { a, b, c, vertexIndex: Math.round(vertexIndex) };
}

export default function App() {
  // Query & state parameters
  const [selectedSymbol, setSelectedSymbol] = useState<string>("RELIANCE.NS");
  const [tickerInput, setTickerInput] = useState<string>("RELIANCE.NS");
  const [selectedRange, setSelectedRange] = useState<string>("1mo");
  const [selectedInterval, setSelectedInterval] = useState<string>("1d");
  
  // App data states
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [searchResults, setSearchResults] = useState<StockItem[]>([]);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [showSearchDropdown, setShowSearchDropdown] = useState<boolean>(false);
  
  const [stockMeta, setStockMeta] = useState<StockMeta | null>(null);
  const [stockHistory, setStockHistory] = useState<StockDataPoint[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Live indices states (Nifty 50, Sensex)
  const [indices, setIndices] = useState<MarketIndex[]>([]);
  const [loadingIndices, setLoadingIndices] = useState<boolean>(true);

  // Filter & Technical indicator states
  const [showSMA20, setShowSMA20] = useState<boolean>(true);
  const [showEMA20, setShowEMA20] = useState<boolean>(false);
  const [showSMA50, setShowSMA50] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<"chart" | "table" | "metrics" | "emaConsole" | "institutionalTrendScreener" | "roundingBottomScreener" | "emaCrossoverScreener" | "niftyPredictiveEngine" | "playbookScreener">("chart");

  // Nifty Predictive Engine State
  const [niftyPrediction, setNiftyPrediction] = useState<any>(null);
  const [isNiftyPredicting, setIsNiftyPredicting] = useState<boolean>(false);
  const [niftyPredictError, setNiftyPredictError] = useState<string | null>(null);
  const [userPcrInput, setUserPcrInput] = useState<string>("");
  const [useCustomPcr, setUseCustomPcr] = useState<boolean>(false);

  // EMA Crossover Backtest Screener State Management
  const [isEMAScanning, setIsEMAScanning] = useState<boolean>(false);
  const [emaScanResults, setEmaScanResults] = useState<any[]>([]);
  const [emaScanHasRun, setEmaScanHasRun] = useState<boolean>(false);
  const [emaScanError, setEmaScanError] = useState<string | null>(null);
  const [emaScanLimit, setEmaScanLimit] = useState<number>(35);
  const [emaScanMarketCap, setEmaScanMarketCap] = useState<"large" | "mid" | "small" | "all">("large");
  const [showOnlyFreshCrossovers, setShowOnlyFreshCrossovers] = useState<boolean>(false);
  const [emaScanStartDate, setEmaScanStartDate] = useState<string>(() => {
    const d = new Date();
    d.setFullYear(d.getFullYear() - 5);
    return d.toISOString().split("T")[0];
  });
  const [emaScanEndDate, setEmaScanEndDate] = useState<string>(() => {
    return new Date().toISOString().split("T")[0];
  });
  const [adaptiveWfo, setAdaptiveWfo] = useState<boolean>(false);

  // Past Signals Modal State Management
  const [isPastSignalsModalOpen, setIsPastSignalsModalOpen] = useState<boolean>(false);
  const [pastSignalsDate, setPastSignalsDate] = useState<string>("2026-03-18");
  const [isFetchingPastSignals, setIsFetchingPastSignals] = useState<boolean>(false);

  // Playbook Screener State Management
  const [playbookTrades, setPlaybookTrades] = useState<any[]>([]);
  const [isPlaybookScanning, setIsPlaybookScanning] = useState<boolean>(false);
  const [playbookNiftyTrend, setPlaybookNiftyTrend] = useState<string>("SIDEWAYS/BEARISH");
  const [playbookDate, setPlaybookDate] = useState<string>("");
  const [playbookError, setPlaybookError] = useState<string | null>(null);
  const [playbookHasRun, setPlaybookHasRun] = useState<boolean>(false);
  const [playbookScanDate, setPlaybookScanDate] = useState<string>("");
  const [pastSignalsResults, setPastSignalsResults] = useState<any[]>([]);
  const [pastSignalsError, setPastSignalsError] = useState<string | null>(null);
  const [pastSignalsIsTradingDay, setPastSignalsIsTradingDay] = useState<boolean>(true);

  // Nifty 500 Scanner State Management
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [scannedResults, setScannedResults] = useState<any[]>([]);
  const [scanLimit, setScanLimit] = useState<number>(100);
  const [scanRange, setScanRange] = useState<string>("3mo");
  const [scanError, setScanError] = useState<string | null>(null);
  const [backtestMode, setBacktestMode] = useState<boolean>(false);
  const [backtestTargetDate, setBacktestTargetDate] = useState<string>("2026-05-20");
  const [screenerHorizon, setScreenerHorizon] = useState<number>(1); // 1 = Daily, 5 = Weekly

  // Rounding Bottom Pattern Screener State Management
  const [isRBScanning, setIsRBScanning] = useState<boolean>(false);
  const [rbResults, setRbResults] = useState<any[]>([]);
  const [rbNiftyBullish, setRbNiftyBullish] = useState<boolean>(true);
  const [rbNiftyReturn3M, setRbNiftyReturn3M] = useState<number>(0);
  const [rbError, setRbError] = useState<string | null>(null);
  const [rbLimit, setRbLimit] = useState<number>(100);
  const [rbNiftyFilter, setRbNiftyFilter] = useState<boolean>(true);
  const [rbMarketCap, setRbMarketCap] = useState<"large" | "mid" | "small">("large");
  const [selectedRBCandidate, setSelectedRBCandidate] = useState<any | null>(null);

  // RSI Probability configurations
  const [rsiTolerance, setRsiTolerance] = useState<number>(5);

  // Institutional Trend Screener State Management
  const [isITScanning, setIsITScanning] = useState<boolean>(false);
  const [itResults, setItResults] = useState<any[]>([]);
  const [itScanMarketCap, setItScanMarketCap] = useState<"large" | "mid" | "small" | "all">("all");
  const [itScanLimit, setItScanLimit] = useState<number>(100);
  const [itTrendFilter, setItTrendFilter] = useState<"bullish" | "bearish" | "all">("all");
  const [itError, setItError] = useState<string | null>(null);
  const [itHasRun, setItHasRun] = useState<boolean>(false);

  // EMA Backtester State Management
  const [backtestCapital, setBacktestCapital] = useState<number>(100000);
  const [selectedEMAInclusions, setSelectedEMAInclusions] = useState<number[]>([5, 9, 10, 13, 20, 21, 50, 100, 200]);
  const [backtestResults, setBacktestResults] = useState<BacktestResult[]>([]);
  const [selectedBacktestPair, setSelectedBacktestPair] = useState<BacktestResult | null>(null);
  const [isBacktesting, setIsBacktesting] = useState<boolean>(false);

  const displayedResults = useMemo(() => {
    if (showOnlyFreshCrossovers) {
      return emaScanResults.filter(item => item.currentStatus.isCrossoverActive);
    }
    return emaScanResults;
  }, [emaScanResults, showOnlyFreshCrossovers]);

  // Pagination for table
  const [currentPage, setCurrentPage] = useState<number>(1);
  const itemsPerPage = 8;

  // Preset quick selections for NSE & BSE
  const NSE_PRESETS = [
    { symbol: "RELIANCE.NS", name: "Reliance Industries", exchange: "NSE" },
    { symbol: "TCS.NS", name: "TCS", exchange: "NSE" },
    { symbol: "HDFCBANK.NS", name: "HDFC Bank", exchange: "NSE" },
    { symbol: "INFY.NS", name: "Infosys", exchange: "NSE" },
    { symbol: "ICICIBANK.NS", name: "ICICI Bank", exchange: "NSE" },
    { symbol: "SBIN.NS", name: "SBI", exchange: "NSE" },
  ];

  const BSE_PRESETS = [
    { symbol: "RELIANCE.BO", name: "Reliance Industries", exchange: "BSE" },
    { symbol: "TCS.BO", name: "TCS", exchange: "BSE" },
    { symbol: "HDFCBANK.BO", name: "HDFC Bank", exchange: "BSE" },
    { symbol: "INFY.BO", name: "Infosys", exchange: "BSE" },
    { symbol: "ICICIBANK.BO", name: "ICICI Bank", exchange: "BSE" },
    { symbol: "SBIN.BO", name: "SBI", exchange: "BSE" },
  ];

  // Preconfigured list of all period and interval options
  const RANGE_OPTIONS = [
    { value: "1d", label: "1 Day" },
    { value: "5d", label: "5 Days" },
    { value: "1mo", label: "1 Month" },
    { value: "3mo", label: "3 Months" },
    { value: "6mo", label: "6 Months" },
    { value: "1y", label: "1 Year" },
    { value: "2y", label: "2 Years" },
    { value: "5y", label: "5 Years" },
    { value: "10y", label: "10 Years" },
    { value: "max", label: "Max" }
  ];

  const INTERVAL_OPTIONS = [
    { value: "5m", label: "5 Min" },
    { value: "15m", label: "15 Min" },
    { value: "30m", label: "30 Min" },
    { value: "1h", label: "1 Hour" },
    { value: "1d", label: "1 Day" },
    { value: "1wk", label: "1 Week" },
    { value: "1mo", label: "1 Month" }
  ];

  const rangeIntervalDefaults: Record<string, string> = {
    "1d": "5m",
    "5d": "15m",
    "1mo": "1d",
    "3mo": "1d",
    "6mo": "1d",
    "1y": "1d",
    "2y": "1d",
    "5y": "1wk",
    "10y": "1wk",
    "max": "1mo"
  };

  const isIntervalCompatible = (range: string, interval: string): boolean => {
    if (range === "1d" || range === "5d") {
      return ["5m", "15m", "30m", "1h", "1d"].includes(interval);
    }
    if (range === "1mo" || range === "3mo" || range === "6mo") {
      return ["30m", "1h", "1d", "1wk", "1mo"].includes(interval);
    }
    if (range === "1y" || range === "2y") {
      return ["1h", "1d", "1wk", "1mo"].includes(interval);
    }
    // 5y, 10y, max
    return ["1d", "1wk", "1mo"].includes(interval);
  };

  // Handle range change and adjust interval to a valid resolution automatically
  const handleRangeChange = (newRange: string) => {
    setSelectedRange(newRange);
    setSelectedInterval(rangeIntervalDefaults[newRange] || "1d");
  };

  // Fetch National/Bombay indices summary
  const fetchIndices = async () => {
    setLoadingIndices(true);
    try {
      const res = await robustFetch("/api/market/indices");
      if (res.ok) {
        const data = await res.json();
        setIndices(data.indices || []);
      }
    } catch (err) {
      console.warn("Error loading indices:", err);
    } finally {
      setLoadingIndices(false);
    }
  };

  // Fetch main historical stock chart and meta data
  const fetchStockHistoryData = async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const url = `/api/stock/history?symbol=${encodeURIComponent(selectedSymbol)}&range=${selectedRange}&interval=${selectedInterval}`;
      const res = await robustFetch(url);
      
      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.error || "Failed to fetch stock history data");
      }
      
      const data = await res.json();
      setStockMeta(data.meta || null);
      
      // Calculate technical indicators (SMA and EMA) dynamically inside React to maintain speed and fluidity
      const rawHistory: StockDataPoint[] = data.history || [];
      const processedHistory = calculateIndicators(rawHistory);
      
      setStockHistory(processedHistory);
      setCurrentPage(1); // reset table page
    } catch (err: any) {
      console.error(err);
      setErrorMsg(err.message || "An unexpected error occurred while fetching historical ticker details.");
    } finally {
      setIsLoading(false);
    }
  };

  // Calculate SMA 20, SMA 50, EMA 20, and RSI 14 indicators for the retrieved historical values
  const calculateIndicators = (data: StockDataPoint[]): StockDataPoint[] => {
    if (data.length === 0) return [];
    
    let result = [...data];

    // Simple Moving Average 20 (SMA 20)
    result = result.map((point, index) => {
      const period = 20;
      if (index < period - 1) return { ...point, sma20: null };
      const slice = result.slice(index - period + 1, index + 1);
      const sum = slice.reduce((acc, p) => acc + p.close, 0);
      return { ...point, sma20: Number((sum / period).toFixed(2)) };
    });

    // Simple Moving Average 50 (SMA 50)
    result = result.map((point, index) => {
      const period = 50;
      if (index < period - 1) return { ...point, sma50: null };
      const slice = result.slice(index - period + 1, index + 1);
      const sum = slice.reduce((acc, p) => acc + p.close, 0);
      return { ...point, sma50: Number((sum / period).toFixed(2)) };
    });

    // Exponential Moving Average 20 (EMA 20)
    const periodEMA = 20;
    const k = 2 / (periodEMA + 1);
    let emaVal = result[0]?.close || 0;
    
    result = result.map((point, index) => {
      if (index === 0) {
        return { ...point, ema20: Number(emaVal.toFixed(2)) };
      }
      emaVal = point.close * k + emaVal * (1 - k);
      return { ...point, ema20: index >= periodEMA - 1 ? Number(emaVal.toFixed(2)) : null };
    });

    // Exponential Moving Average 200 (EMA 200)
    const periodEMA200 = 200;
    const k200 = 2 / (periodEMA200 + 1);
    let emaVal200 = result[0]?.close || 0;
    result = result.map((point, index) => {
      if (index === 0) {
        return { ...point, ema200: Number(emaVal200.toFixed(2)) };
      }
      emaVal200 = point.close * k200 + emaVal200 * (1 - k200);
      return { ...point, ema200: index >= periodEMA200 - 1 ? Number(emaVal200.toFixed(2)) : null };
    });

    // Relative Strength Index 14 (RSI 14)
    const rsiPeriod = 14;
    const rsiValues = Array(result.length).fill(null);
    if (result.length > rsiPeriod) {
      let gains = 0;
      let losses = 0;
      
      // Initial period RSI (simple average)
      for (let i = 1; i <= rsiPeriod; i++) {
        const change = result[i].close - result[i - 1].close;
        if (change > 0) {
          gains += change;
        } else {
          losses -= change;
        }
      }
      
      let avgGain = gains / rsiPeriod;
      let avgLoss = losses / rsiPeriod;
      
      if (avgLoss === 0) {
        rsiValues[rsiPeriod] = 100;
      } else {
        const rs = avgGain / avgLoss;
        rsiValues[rsiPeriod] = Number((100 - 100 / (1 + rs)).toFixed(2));
      }
      
      // Smoothed RMA (Wilder's smoothing)
      for (let i = rsiPeriod + 1; i < result.length; i++) {
        const change = result[i].close - result[i - 1].close;
        const gain = change > 0 ? change : 0;
        const loss = change < 0 ? -change : 0;
        
        avgGain = (avgGain * (rsiPeriod - 1) + gain) / rsiPeriod;
        avgLoss = (avgLoss * (rsiPeriod - 1) + loss) / rsiPeriod;
        
        if (avgLoss === 0) {
          rsiValues[i] = 100;
        } else {
          const rs = avgGain / avgLoss;
          rsiValues[i] = Number((100 - 100 / (1 + rs)).toFixed(2));
        }
      }
    }
    
    result = result.map((point, index) => {
      return { ...point, rsi: rsiValues[index] };
    });

    return result;
  };

  const calculateEMAValues = (data: StockDataPoint[], period: number): (number | null)[] => {
    if (data.length === 0) return [];
    const k = 2 / (period + 1);
    const emaValues: (number | null)[] = [];
    let emaVal = data[0].close;
    emaValues.push(emaVal);
    for (let i = 1; i < data.length; i++) {
      emaVal = data[i].close * k + emaVal * (1 - k);
      emaValues.push(Number(emaVal.toFixed(2)));
    }
    return emaValues;
  };

  const runBacktestAllCombinations = () => {
    if (stockHistory.length === 0) return;
    
    setIsBacktesting(true);
    setSelectedBacktestPair(null);
    
    setTimeout(() => {
      const activeEMAs = [...selectedEMAInclusions].sort((a, b) => a - b);
      const results: BacktestResult[] = [];
      
      const emaCache: Record<number, (number | null)[]> = {};
      for (const p of activeEMAs) {
        emaCache[p] = calculateEMAValues(stockHistory, p);
      }
      
      for (let i = 0; i < activeEMAs.length; i++) {
        for (let j = i + 1; j < activeEMAs.length; j++) {
          const fast = activeEMAs[i];
          const slow = activeEMAs[j];
          
          let position: { entryPrice: number; shares: number; entryDate: string; cash: number; capitalAtEntry: number } | null = null;
          let currentCapital = backtestCapital;
          const completedTrades: BacktestTrade[] = [];
          let grossProfit = 0;
          let grossLoss = 0;
          let winningTrades = 0;
          let losingTrades = 0;
          
          for (let k = slow; k < stockHistory.length; k++) {
            const prevFast = emaCache[fast][k - 1];
            const prevSlow = emaCache[slow][k - 1];
            const currFast = emaCache[fast][k];
            const currSlow = emaCache[slow][k];
            
            if (prevFast === null || prevSlow === null || currFast === null || currSlow === null ||
                prevFast === undefined || prevSlow === undefined || currFast === undefined || currSlow === undefined) {
              continue;
            }
            
            const closePrice = stockHistory[k].close;
            const dateStr = stockHistory[k].date;
            
            const isGoldenCross = prevFast <= prevSlow && currFast > currSlow;
            const isDeathCross = prevFast >= prevSlow && currFast < currSlow;
            
            if (isGoldenCross && !position) {
              const shares = Math.floor(currentCapital / closePrice);
              if (shares > 0) {
                const cost = shares * closePrice;
                const remCash = currentCapital - cost;
                position = {
                  entryPrice: closePrice,
                  shares,
                  entryDate: dateStr,
                  cash: remCash,
                  capitalAtEntry: currentCapital
                };
              }
            } else if (isDeathCross && position) {
              const exitValue = position.shares * closePrice;
              const finalVal = exitValue + position.cash;
              const profitAmt = finalVal - position.capitalAtEntry;
              const profitPct = ((closePrice - position.entryPrice) / position.entryPrice) * 100;
              
              if (profitAmt > 0) {
                grossProfit += profitAmt;
                winningTrades++;
              } else {
                grossLoss += Math.abs(profitAmt);
                losingTrades++;
              }
              
              completedTrades.push({
                type: "LONG",
                entryDate: position.entryDate,
                entryPrice: position.entryPrice,
                exitDate: dateStr,
                exitPrice: closePrice,
                profitPercent: Number(profitPct.toFixed(2)),
                profitAmount: Number(profitAmt.toFixed(2)),
                capitalAfter: Number(finalVal.toFixed(2))
              });
              
              currentCapital = finalVal;
              position = null;
            }
          }
          
          if (position && stockHistory.length > 0) {
            const lastBar = stockHistory[stockHistory.length - 1];
            const exitValue = position.shares * lastBar.close;
            const finalVal = exitValue + position.cash;
            const profitAmt = finalVal - position.capitalAtEntry;
            const profitPct = ((lastBar.close - position.entryPrice) / position.entryPrice) * 100;
            
            if (profitAmt > 0) {
              grossProfit += profitAmt;
              winningTrades++;
            } else {
              grossLoss += Math.abs(profitAmt);
              losingTrades++;
            }
            
            completedTrades.push({
              type: "OPEN (LIQ)",
              entryDate: position.entryDate,
              entryPrice: position.entryPrice,
              exitDate: lastBar.date + " (Unclosed)",
              exitPrice: lastBar.close,
              profitPercent: Number(profitPct.toFixed(2)),
              profitAmount: Number(profitAmt.toFixed(2)),
              capitalAfter: Number(finalVal.toFixed(2))
            });
            
            currentCapital = finalVal;
            position = null;
          }
          
          const totalTrades = completedTrades.length;
          const winRate = totalTrades > 0 ? (winningTrades / totalTrades) * 100 : 0;
          const profitFactor = grossLoss === 0 ? (grossProfit > 0 ? 99.9 : 1.0) : (grossProfit / grossLoss);
          const netProfitPercent = ((currentCapital - backtestCapital) / backtestCapital) * 100;
          const totalProfitInRupees = currentCapital - backtestCapital;
          
          results.push({
            fast,
            slow,
            totalTrades,
            winningTrades,
            losingTrades,
            winRate: Number(winRate.toFixed(1)),
            profitFactor: Number(profitFactor.toFixed(2)),
            finalCapital: Number(currentCapital.toFixed(2)),
            netProfitPercent: Number(netProfitPercent.toFixed(2)),
            totalProfitInRupees: Number(totalProfitInRupees.toFixed(2)),
            trades: completedTrades
          });
        }
      }
      
      results.sort((a, b) => b.netProfitPercent - a.netProfitPercent);
      
      setBacktestResults(results);
      setIsBacktesting(false);
    }, 400);
  };

  // Perform search queries on query inputs
  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults([]);
      setShowSearchDropdown(false);
      return;
    }

    const delayDebounceFn = setTimeout(async () => {
      setIsSearching(true);
      try {
        const res = await robustFetch(`/api/stock/search?q=${encodeURIComponent(searchQuery)}`);
        if (res.ok) {
          const data = await res.json();
          setSearchResults(data.stocks || []);
          setShowSearchDropdown(true);
        }
      } catch (err) {
        console.error("Search error:", err);
      } finally {
        setIsSearching(false);
      }
    }, 450); // debounce API requests by 450ms

    return () => clearTimeout(delayDebounceFn);
  }, [searchQuery]);

  // Initial loading triggered on boot
  useEffect(() => {
    fetchIndices();
    fetchStockHistoryData();
    // Refresh indices every 60 seconds
    const intervalId = setInterval(fetchIndices, 60000);
    return () => clearInterval(intervalId);
  }, [selectedSymbol, selectedRange, selectedInterval]);

  // Clean up stale backtest records when stock selection or period updates
  useEffect(() => {
    setBacktestResults([]);
    setSelectedBacktestPair(null);
  }, [stockHistory]);

  // Stub states/variables for deactivated logistic regression to resolve compiler checks
  const lrBacktestDate = "LATEST";
  const setLrBacktestDate = (val: string) => {};
  const logisticRegressionInsights = null as any;

  // Trigger Nifty prediction when tab changes to engine
  useEffect(() => {
    if (activeTab === "niftyPredictiveEngine") {
      fetchNiftyPrediction(useCustomPcr && userPcrInput ? Number(userPcrInput) : undefined);
    }
  }, [activeTab]);

  // Clean up selected Rounding Bottom Candidate if symbol changes manually
  useEffect(() => {
    if (selectedRBCandidate && selectedRBCandidate.symbol !== selectedSymbol) {
      setSelectedRBCandidate(null);
    }
  }, [selectedSymbol, selectedRBCandidate]);

  // Dynamic RSI-based predictive probability calculator based on historical overlaps
  const rsiInsights = useMemo(() => {
    if (stockHistory.length < 15) return null;
    
    // Find the latest valid RSI value
    let latestRsi: number | null = null;
    let latestRsiDate = "";
    let latestClose = 0;
    
    for (let i = stockHistory.length - 1; i >= 0; i--) {
      if (stockHistory[i].rsi !== null && stockHistory[i].rsi !== undefined) {
        latestRsi = stockHistory[i].rsi!;
        latestRsiDate = stockHistory[i].date;
        latestClose = stockHistory[i].close;
        break;
      }
    }
    
    if (latestRsi === null) return null;
    
    const minRsi = Math.max(0, latestRsi - rsiTolerance);
    const maxRsi = Math.min(100, latestRsi + rsiTolerance);
    
    let totalMatches = 0;
    let upDays = 0;
    let downDays = 0;
    let flatDays = 0;
    let totalUpPct = 0;
    let totalDownPct = 0;
    
    // Lists of matching occurrences to display in a tabular format in the tab! High craftsmanship!
    const matchesList: {
      date: string;
      rsi: number;
      close: number;
      nextDate: string;
      nextClose: number;
      changePercent: number;
      wentUp: boolean;
    }[] = [];
    
    // Search history (excluding the very last item because it doesn't have a "next day" yet)
    for (let i = 0; i < stockHistory.length - 1; i++) {
      const curr = stockHistory[i];
      if (curr.rsi === null || curr.rsi === undefined) continue;
      
      if (curr.rsi >= minRsi && curr.rsi <= maxRsi) {
        const next = stockHistory[i + 1];
        const change = next.close - curr.close;
        const changePct = Number(((change / curr.close) * 100).toFixed(2));
        
        totalMatches++;
        if (change > 0) {
          upDays++;
          totalUpPct += changePct;
        } else if (change < 0) {
          downDays++;
          totalDownPct += Math.abs(changePct);
        } else {
          flatDays++;
        }
        
        matchesList.push({
          date: curr.date,
          rsi: curr.rsi,
          close: curr.close,
          nextDate: next.date,
          nextClose: next.close,
          changePercent: changePct,
          wentUp: change > 0
        });
      }
    }
    
    const upProbability = totalMatches > 0 ? Number(((upDays / totalMatches) * 100).toFixed(1)) : 0;
    const downProbability = totalMatches > 0 ? Number(((downDays / totalMatches) * 100).toFixed(1)) : 0;
    const flatProbability = totalMatches > 0 ? Number(((flatDays / totalMatches) * 100).toFixed(1)) : 0;
    const avgUpPct = upDays > 0 ? Number((totalUpPct / upDays).toFixed(2)) : 0;
    const avgDownPct = downDays > 0 ? Number((totalDownPct / downDays).toFixed(2)) : 0;
    
    return {
      latestRsi,
      latestRsiDate,
      latestClose,
      minRsi: Number(minRsi.toFixed(2)),
      maxRsi: Number(maxRsi.toFixed(2)),
      totalMatches,
      upDays,
      downDays,
      flatDays,
      upProbability,
      downProbability,
      flatProbability,
      avgUpPct,
      avgDownPct,
      matchesList: matchesList.reverse() // show latest first
    };
  }, [stockHistory, rsiTolerance]);

  // Clientside parabolic fitting for the highlighted mode
  const chartDataWithParabola = useMemo(() => {
    if (!selectedRBCandidate || selectedRBCandidate.symbol !== selectedSymbol || stockHistory.length === 0) {
      return stockHistory;
    }
    const windowSize = Math.min(180, stockHistory.length);
    const pointsToFit = stockHistory.slice(-windowSize);
    const pricesToFit = pointsToFit.map(p => p.close);
    const { a, b, c, vertexIndex } = fitParabolicCurveClient(pricesToFit);

    const startFittingIdx = stockHistory.length - windowSize;

    return stockHistory.map((point, index) => {
      if (index < startFittingIdx) {
        return { ...point, rbParabola: null, isPatternRegion: false };
      }
      const relativeIdx = index - startFittingIdx;
      const fittedPrice = a * relativeIdx * relativeIdx + b * relativeIdx + c;
      return {
        ...point,
        rbParabola: Number(fittedPrice.toFixed(2)),
        isPatternRegion: true,
        isPatternStart: relativeIdx === 0,
        isPatternBottom: relativeIdx === Math.round(vertexIndex),
        isPatternNow: relativeIdx === windowSize - 1
      };
    });
  }, [stockHistory, selectedRBCandidate, selectedSymbol]);

  const rbDates = useMemo(() => {
    if (!selectedRBCandidate || selectedRBCandidate.symbol !== selectedSymbol || stockHistory.length === 0) {
      return null;
    }
    const windowSize = Math.min(180, stockHistory.length);
    const startFittingIdx = stockHistory.length - windowSize;
    
    const pointsToFit = stockHistory.slice(-windowSize);
    const pricesToFit = pointsToFit.map(p => p.close);
    const { vertexIndex } = fitParabolicCurveClient(pricesToFit);
    
    const actualVertexIdx = Math.min(stockHistory.length - 1, Math.max(startFittingIdx, startFittingIdx + Math.round(vertexIndex)));
    const latestIdx = stockHistory.length - 1;
    
    return {
      startDate: stockHistory[startFittingIdx]?.date || "",
      startPrice: stockHistory[startFittingIdx]?.close || 0,
      bottomDate: stockHistory[actualVertexIdx]?.date || "",
      bottomPrice: stockHistory[actualVertexIdx]?.close || 0,
      endDate: stockHistory[latestIdx]?.date || "",
      endPrice: stockHistory[latestIdx]?.close || 0,
    };
  }, [stockHistory, selectedRBCandidate, selectedSymbol]);



  // Day of the Week Seasonal and Return Engine
  const dayOfWeekInsights = useMemo(() => {
    if (stockHistory.length < 5) return null;

    const daysMap: { [key: number]: {
      dayNum: number;
      dayName: string;
      totalSessions: number;
      bullishSessions: number; // close > prev_close
      bearishSessions: number; // close < prev_close
      flatSessions: number;    // close === prev_close
      sumPctChange: number;
      greenCandleSessions: number; // close > open
      redCandleSessions: number;   // close < open
      flatCandleSessions: number;  // close === open
      returnsList: number[];
    }} = {};

    const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

    // Initialize map
    for (let i = 0; i < 7; i++) {
      daysMap[i] = {
        dayNum: i,
        dayName: dayNames[i],
        totalSessions: 0,
        bullishSessions: 0,
        bearishSessions: 0,
        flatSessions: 0,
        sumPctChange: 0,
        greenCandleSessions: 0,
        redCandleSessions: 0,
        flatCandleSessions: 0,
        returnsList: []
      };
    }

    // Modern Intl timezone-aware formatter for Asia/Kolkata weekday parsing
    const kolkataWeekdayFormatter = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Kolkata",
      weekday: "long"
    });

    // Process chronological data
    for (let i = 1; i < stockHistory.length; i++) {
      const prev = stockHistory[i - 1];
      const curr = stockHistory[i];

      let dayNum = -1;
      if (curr.timestamp) {
        try {
          const dayName = kolkataWeekdayFormatter.format(new Date(curr.timestamp * 1000));
          dayNum = dayNames.indexOf(dayName);
        } catch (e) {
          console.error("Error formatting day name from timestamp: ", e);
        }
      }

      if (dayNum < 0 || dayNum > 6 || isNaN(dayNum)) continue;

      const change = curr.close - prev.close;
      const changePct = (change / prev.close) * 100;

      const dayObj = daysMap[dayNum];
      if (!dayObj) continue;

      dayObj.totalSessions++;
      dayObj.sumPctChange += changePct;
      dayObj.returnsList.push(changePct);

      if (change > 0) {
        dayObj.bullishSessions++;
      } else if (change < 0) {
        dayObj.bearishSessions++;
      } else {
        dayObj.flatSessions++;
      }

      // Check Intraday Candle body (Green vs Red)
      if (curr.open) {
        if (curr.close > curr.open) {
          dayObj.greenCandleSessions++;
        } else if (curr.close < curr.open) {
          dayObj.redCandleSessions++;
        } else {
          dayObj.flatCandleSessions++;
        }
      } else {
        if (change > 0) {
          dayObj.greenCandleSessions++;
        } else if (change < 0) {
          dayObj.redCandleSessions++;
        } else {
          dayObj.flatCandleSessions++;
        }
      }
    }

    // Format stats list (Only including days that have at least 1 session)
    const stats = Object.values(daysMap)
      .filter(d => d.totalSessions > 0)
      .map(d => {
        const total = d.totalSessions;
        const bullishPct = total > 0 ? Number(((d.bullishSessions / total) * 100).toFixed(1)) : 0;
        const bearishPct = total > 0 ? Number(((d.bearishSessions / total) * 100).toFixed(1)) : 0;
        const flatPct = total > 0 ? Number(((d.flatSessions / total) * 100).toFixed(1)) : 0;
        const avgReturn = total > 0 ? Number((d.sumPctChange / total).toFixed(2)) : 0;

        const greenPct = total > 0 ? Number(((d.greenCandleSessions / total) * 100).toFixed(1)) : 0;
        const redPct = total > 0 ? Number(((d.redCandleSessions / total) * 100).toFixed(1)) : 0;
        const flatCandlePct = total > 0 ? Number(((d.flatCandleSessions / total) * 100).toFixed(1)) : 0;

        const maxUp = d.returnsList.length > 0 ? Number(Math.max(...d.returnsList, 0).toFixed(2)) : 0;
        const maxDown = d.returnsList.length > 0 ? Number(Math.min(...d.returnsList, 0).toFixed(2)) : 0;

        return {
          dayNum: d.dayNum,
          dayName: d.dayName,
          totalSessions: total,
          bullishSessions: d.bullishSessions,
          bearishSessions: d.bearishSessions,
          flatSessions: d.flatSessions,
          bullishPct,
          bearishPct,
          flatPct,
          avgReturn,
          greenCandleSessions: d.greenCandleSessions,
          redCandleSessions: d.redCandleSessions,
          greenPct,
          redPct,
          flatCandlePct,
          maxUp,
          maxDown
        };
      });

    // Sort by standard week-day order (Monday to Friday, then Sat, Sun)
    const getSortOrder = (dayNum: number) => {
      if (dayNum === 0) return 7;
      return dayNum;
    };
    stats.sort((a, b) => getSortOrder(a.dayNum) - getSortOrder(b.dayNum));

    // Calculate Next Trading Day details based on last stock history item
    let nextTradingDayName = "Unknown";
    let nextTradingDayNum = -1;
    let nextDayStats = null;
    let lastDateName = "";
    let lastDayOfWeekName = "";

    if (stockHistory.length > 0) {
      const lastItem = stockHistory[stockHistory.length - 1];
      lastDateName = lastItem.date;
      
      let lastDayNum = -1;
      if (lastItem.timestamp) {
        try {
          const lastDayName = kolkataWeekdayFormatter.format(new Date(lastItem.timestamp * 1000));
          lastDayNum = dayNames.indexOf(lastDayName);
        } catch (e) {
          console.error("Error formatting day name from lastItem timestamp: ", e);
        }
      }

      if (lastDayNum >= 0 && lastDayNum <= 6 && !isNaN(lastDayNum)) {
        lastDayOfWeekName = dayNames[lastDayNum];
        // Friday (5) / Sat (6) / Sun (0) -> Mon (1)
        if (lastDayNum === 5 || lastDayNum === 6) {
          nextTradingDayNum = 1;
        } else if (lastDayNum === 0) {
          nextTradingDayNum = 1;
        } else {
          nextTradingDayNum = lastDayNum + 1;
        }
        nextTradingDayName = dayNames[nextTradingDayNum];
        nextDayStats = stats.find(s => s.dayNum === nextTradingDayNum) || null;
      }
    }

    return {
      stats,
      nextTradingDayName,
      nextTradingDayNum,
      nextDayStats,
      lastDateName,
      lastDayOfWeekName
    };
  }, [stockHistory]);

  // Custom formatted stock summary calculation for statistical metric tab
  const metrics = useMemo(() => {
    if (stockHistory.length === 0) return null;
    
    const closes = stockHistory.map(h => h.close);
    const volumes = stockHistory.map(h => h.volume);
    
    const highestClose = Math.max(...closes);
    const lowestClose = Math.min(...closes);
    const averageClose = closes.reduce((sum, val) => sum + val, 0) / closes.length;
    const totalVolume = volumes.reduce((sum, val) => sum + val, 0);
    
    // Calculate Standard Deviation for historical closes
    const variance = closes.reduce((sum, val) => sum + Math.pow(val - averageClose, 2), 0) / closes.length;
    const stdDev = Math.sqrt(variance);

    // Calculate dynamic returns over selected timeframe
    const firstVal = closes[0];
    const lastVal = closes[closes.length - 1];
    const periodReturn = lastVal - firstVal;
    const periodReturnPct = (periodReturn / firstVal) * 100;

    return {
      highestClose: Number(highestClose.toFixed(2)),
      lowestClose: Number(lowestClose.toFixed(2)),
      averageClose: Number(averageClose.toFixed(2)),
      totalVolume: Math.round(totalVolume),
      stdDev: Number(stdDev.toFixed(2)),
      periodReturn: Number(periodReturn.toFixed(2)),
      periodReturnPct: Number(periodReturnPct.toFixed(2))
    };
  }, [stockHistory]);



  // Real-Time Nifty 500 scanner caller
  const runNifty500Scan = async () => {
    setIsScanning(true);
    setScanError(null);
    try {
      const url = backtestMode 
        ? `/api/scanner/nifty500?limit=${scanLimit}&range=${scanRange}&backtestDate=${backtestTargetDate}&horizon=${screenerHorizon}`
        : `/api/scanner/nifty500?limit=${scanLimit}&range=${scanRange}&horizon=${screenerHorizon}`;
      const response = await robustFetch(url);
      if (!response.ok) {
        throw new Error(`Technical Screener responded with HTTP status ${response.status}`);
      }
      const data = await response.json();
      if (data.success && data.rawResults) {
        setScannedResults(data.rawResults);
      } else {
        throw new Error(data.error || "Failed to retrieve scanned datasets.");
      }
    } catch (err: any) {
      console.error("Nifty Scanner error:", err);
      setScanError(err.message || "An unexpected network or rate-limiting block occurred.");
    } finally {
      setIsScanning(false);
    }
  };

  // Real-time Rounding Bottom scanner caller
  const runRoundingBottomScan = async () => {
    setIsRBScanning(true);
    setRbError(null);
    try {
      const url = `/api/scanner/rounding-bottom?limit=${rbLimit}&niftyTrendFilter=${rbNiftyFilter}&capType=${rbMarketCap}`;
      const response = await robustFetch(url);
      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.error || `Screener responded with status ${response.status}`);
      }
      const data = await response.json();
      if (data.success) {
        setRbResults(data.screenedList || []);
        setRbNiftyBullish(data.niftyBullish);
        setRbNiftyReturn3M(data.niftyReturn3M || 0);
      } else {
        throw new Error(data.error || "Failed to retrieve rounding bottom candidates.");
      }
    } catch (err: any) {
      console.error("Rounding Bottom Scanner error:", err);
      setRbError(err.message || "An unexpected network or rate-limiting block occurred.");
    } finally {
      setIsRBScanning(false);
    }
  };

  // Real-time EMA Crossover Backtest Screener caller (5-Year historic scan)
  const runEMACrossoverScan = async () => {
    setIsEMAScanning(true);
    setEmaScanError(null);
    try {
      const url = `/api/scanner/ema-crossover?limit=${emaScanLimit}&capType=${emaScanMarketCap}&startDate=${emaScanStartDate}&endDate=${emaScanEndDate}&adaptiveWfo=${adaptiveWfo}`;
      const response = await robustFetch(url);
      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.error || `Screener responded with status ${response.status}`);
      }
      const data = await response.json();
      if (data.success) {
        setEmaScanResults(data.top10Best || []);
        setEmaScanHasRun(true);
      } else {
        throw new Error(data.error || "Failed to retrieve EMA crossover candidates.");
      }
    } catch (err: any) {
      console.error("EMA Crossover Scanner error:", err);
      setEmaScanError(err.message || "An unexpected network or rate-limiting block occurred.");
    } finally {
      setIsEMAScanning(false);
    }
  };

  // Real-time Playbook Screener Caller
  const runPlaybookScan = async () => {
    setIsPlaybookScanning(true);
    setPlaybookError(null);
    try {
      const url = `/api/scanner/playbook-best-trades${playbookScanDate ? `?date=${playbookScanDate}` : ""}`;
      const response = await robustFetch(url);
      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.error || `Screener responded with status ${response.status}`);
      }
      const data = await response.json();
      if (data.success) {
        setPlaybookTrades(data.trades || []);
        setPlaybookNiftyTrend(data.niftyTrend || "SIDEWAYS/BEARISH");
        setPlaybookDate(data.date || "");
        setPlaybookHasRun(true);
      } else {
        throw new Error(data.error || "Failed to retrieve playbook trade candidates.");
      }
    } catch (err: any) {
      console.error("Playbook Scanner error:", err);
      setPlaybookError(err.message || "An unexpected network or rate-limiting block occurred.");
    } finally {
      setIsPlaybookScanning(false);
    }
  };

  // Fetch past signals caller
  const fetchPastSignals = async () => {
    setIsFetchingPastSignals(true);
    setPastSignalsError(null);
    try {
      const url = `/api/scanner/past-signals?date=${pastSignalsDate}`;
      const response = await robustFetch(url);
      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.error || `Screener responded with status ${response.status}`);
      }
      const data = await response.json();
      if (data.success) {
        setPastSignalsResults(data.signals || []);
        setPastSignalsIsTradingDay(data.isTradingDay);
      } else {
        throw new Error(data.error || "Failed to retrieve past signals.");
      }
    } catch (err: any) {
      console.error("Past signals fetch error:", err);
      setPastSignalsError(err.message || "An unexpected error occurred.");
    } finally {
      setIsFetchingPastSignals(false);
    }
  };

  // Real-time Institutional Trend Screener caller
  const runInstitutionalTrendScan = async () => {
    setIsITScanning(true);
    setItError(null);
    try {
      const url = `/api/scanner/institutional-trend?limit=${itScanLimit}&capType=${itScanMarketCap}&trendFilter=${itTrendFilter}`;
      const response = await robustFetch(url);
      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.error || `Screener responded with status ${response.status}`);
      }
      const data = await response.json();
      if (data.success) {
        setItResults(data.screenedList || []);
        setItHasRun(true);
      } else {
        throw new Error(data.error || "Failed to retrieve Institutional Trend candidates.");
      }
    } catch (err: any) {
      console.error("Institutional Trend Scanner error:", err);
      setItError(err.message || "An unexpected network or rate-limiting block occurred.");
    } finally {
      setIsITScanning(false);
    }
  };

  // Fetch Nifty Next-Day Prediction
  const fetchNiftyPrediction = async (customPcr?: number) => {
    setIsNiftyPredicting(true);
    setNiftyPredictError(null);
    try {
      let url = "/api/nifty/predict";
      if (customPcr !== undefined && !isNaN(customPcr)) {
        url += `?pcr=${customPcr}`;
      }
      const response = await robustFetch(url);
      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.error || `Prediction engine responded with status ${response.status}`);
      }
      const data = await response.json();
      setNiftyPrediction(data);
    } catch (err: any) {
      console.error("Nifty Prediction Engine error:", err);
      setNiftyPredictError(err.message || "An unexpected error occurred while fetching predictions.");
    } finally {
      setIsNiftyPredicting(false);
    }
  };

  // Export Institutional Trend Screener report
  const downloadInstitutionalTrendCSV = () => {
    if (itResults.length === 0) return;
    const headers = [
      "Rank",
      "Symbol",
      "Company Name",
      "Close Price (INR)",
      "200-day EMA (INR)",
      "Distance from EMA (%)",
      "Trend Alignment",
      "20-day Average Volume",
      "Volume Spike Ratio"
    ];
    
    const csvRows = [headers.join(",")];
    itResults.forEach((item, index) => {
      csvRows.push([
        index + 1,
        `"${item.symbol}"`,
        `"${item.name.replace(/"/g, '""')}"`,
        item.close,
        item.ema200,
        `${item.distancePercent}%`,
        item.trend,
        item.avgVolume20,
        `${item.volumeSpikeRatio}x`
      ].join(","));
    });
    
    const blob = new Blob([csvRows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Nifty500_Institutional_Trend_Alignment_Report.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Export Rounding Bottom Pattern Screener report
  const downloadRoundingBottomCSV = () => {
    if (rbResults.length === 0) return;
    const headers = [
      "Probability Rank",
      "Symbol",
      "Company Name",
      "Close Price (INR)",
      "Combined Success Margin (%)",
      "Fitting (Fitting %)",
      "Volume Profile Score",
      "Breakout Volume Spike",
      "Meets Sweet Spot",
      "RS vs Nifty 3M (%)",
      "Fundamental Score",
      "ROE (%)",
      "P/E Ratio",
      "Debt-to-Equity",
      "Operating Margin (%)"
    ];
    
    const csvRows = [headers.join(",")];
    rbResults.forEach((item, index) => {
      const f = item.fundamentals || {};
      csvRows.push([
        index + 1,
        `"${item.symbol}"`,
        `"${item.name.replace(/"/g, '""')}"`,
        item.close,
        `${item.combinedProbability}%`,
        `${item.fittingAccuracy}%`,
        item.volumeScore,
        item.breakoutVolumeRatio !== undefined ? `${item.breakoutVolumeRatio}x` : "1.0x",
        item.meetsSweetSpot ? "YES" : "NO",
        `${item.rsPercent}%`,
        item.fundamentalScore,
        f.roe !== null ? `${(f.roe * 100).toFixed(1)}%` : "N/A",
        f.pe !== null ? f.pe.toFixed(1) : "N/A",
        f.debtToEquity !== null ? f.debtToEquity.toFixed(2) : "N/A",
        f.operatingMargin !== null ? `${(f.operatingMargin * 100).toFixed(1)}%` : "N/A"
      ].join(","));
    });
    
    const blob = new Blob([csvRows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Nifty500_Rounding_Bottom_High_Probability_List.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Export Nifty 500 Screener report
  const downloadScreenerCSV = () => {
    if (scannedResults.length === 0) return;
    const isBacktestingSession = scannedResults[0]?.backtest?.isBacktest;
    const isWeeklyHorizon = scannedResults[0]?.backtest?.horizon === 5 || screenerHorizon === 5;
    
    const headers = isBacktestingSession
      ? ["Rank", "Symbol", "Company Name", "Close on Target Date (INR)", "Bullish Probability (%)", "Prediction Date", isWeeklyHorizon ? "Next Week Verification Date" : "Next Session Date", isWeeklyHorizon ? "Next Week Close (INR)" : "Next Close (INR)", isWeeklyHorizon ? "Next Week Return (%)" : "Next Return (%)", "Outcome", "Current Close (INR)", "Return to Current (%)", "Model Accuracy (%)"]
      : ["Rank", "Symbol", "Company Name", "Close (INR)", "Bullish Probability (UP %)", "Bearish Probability (DOWN %)", "Model Accuracy (%)", "Volume Ratio", "EMA Trend", "RSI 14"];
    
    const csvRows = [headers.join(",")];
    scannedResults.forEach((item, index) => {
      if (isBacktestingSession && item.backtest) {
        const b = item.backtest;
        csvRows.push([
          index + 1,
          `"${item.symbol}"`,
          `"${item.name.replace(/"/g, '""')}"`,
          item.close,
          `${item.probabilityUp}%`,
          b.predictionDate,
          b.nextTradingDate || "N/A",
          b.actualNextClose || "N/A",
          b.actualNextReturn !== null ? `${b.actualNextReturn}%` : "N/A",
          b.predictionMatch !== null ? (b.predictionMatch ? "SUCCESS" : "MISSED") : "N/A",
          b.currentClose,
          `${b.totalReturnToCurrent}%`,
          `${item.accuracy}%`
        ].join(","));
      } else {
        csvRows.push([
          index + 1,
          `"${item.symbol}"`,
          `"${item.name.replace(/"/g, '""')}"`,
          item.close,
          `${item.probabilityUp}%`,
          `${item.probabilityDown}%`,
          `${item.accuracy}%`,
          `${item.volumeRatio}x`,
          item.emaTrend,
          item.rsi
        ].join(","));
      }
    });
    
    const blob = new Blob([csvRows.join("\n")], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = isBacktestingSession 
      ? `Nifty500_Backtest_Validation_Report_${scannedResults[0].backtest.predictionDate}.csv`
      : `Nifty500_Screener_Combined_Probability_Report.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // CSV Exporter for Stock Historical Datapoints
  const downloadCSV = () => {
    if (stockHistory.length === 0) return;
    
    const headers = ["Date/Time", "Open (INR)", "High (INR)", "Low (INR)", "Close (INR)", "Volume", "SMA20", "EMA20"];
    const csvRows = [headers.join(",")];

    stockHistory.forEach((p) => {
      const row = [
        `"${p.date}"`,
        p.open,
        p.high,
        p.low,
        p.close,
        p.volume,
        p.sma20 || "",
        p.ema20 || ""
      ];
      csvRows.push(row.join(","));
    });

    const csvContent = "data:text/csv;charset=utf-8," + csvRows.join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `${selectedSymbol}_historical_data_${selectedRange}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Change of selected item from suggestion dropdown or quick presets
  const selectTicker = (item: StockItem) => {
    setSelectedSymbol(item.symbol);
    setTickerInput(item.symbol);
    setSearchQuery("");
    setShowSearchDropdown(false);
  };

  // Helper calculation for market price direction metrics
  const isPriceUp = stockMeta ? (stockMeta.regularMarketPrice >= stockMeta.chartPreviousClose) : true;
  const priceChange = stockMeta ? (stockMeta.regularMarketPrice - stockMeta.chartPreviousClose) : 0;
  const priceChangePct = stockMeta && stockMeta.chartPreviousClose !== 0 ? (priceChange / stockMeta.chartPreviousClose * 100) : 0;

  // Pagination bounds for data grid view
  const totalPages = Math.ceil(stockHistory.length / itemsPerPage);
  const paginatedHistory = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    return stockHistory.slice(startIndex, startIndex + itemsPerPage);
  }, [stockHistory, currentPage]);

  return (
    <div className="min-h-screen bg-[#0a0a0c] text-[#e2e2e4] flex flex-col antialiased">
      
      {/* Upper Ticker Banner for NIFTY & SENSEX */}
      <div className="bg-[#0f1013] text-slate-350 py-3 px-6 shadow-inner border-b border-white/10 text-xs font-medium">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse shadow-[0_0_8px_rgba(16,185,129,0.5)]"></span>
            <span className="text-slate-400 font-mono tracking-wide uppercase text-[11px]">NSE & BSE Real-Time Feed Active</span>
          </div>
          <div className="flex items-center gap-4 overflow-x-auto w-full md:w-auto pb-1 md:pb-0 justify-center">
            {loadingIndices ? (
              <div className="flex items-center gap-2 text-amber-500/80 text-[11px] font-mono">
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                <span>SYNCING YAHOO DATA...</span>
              </div>
            ) : (
              indices.map((idx) => (
                <div key={idx.symbol} className="flex items-center gap-2 backdrop-blur-md bg-white/[0.03] py-1.5 px-3.5 rounded-lg min-w-[170px] border border-white/5">
                  <span className="text-white/40 font-mono text-[10px] uppercase tracking-wider">{idx.fullName}:</span>
                  <span className="font-mono font-bold text-white text-xs">{idx.price.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
                  <span className={`flex items-center font-mono text-[11px] font-extrabold ${idx.change >= 0 ? "text-emerald-400" : "text-rose-450"}`}>
                    {idx.change >= 0 ? <TrendingUp className="h-3 w-3 mr-0.5" /> : <TrendingDown className="h-3 w-3 mr-0.5" />}
                    {idx.change >= 0 ? "+" : ""}{idx.changePct}%
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Main Header bar */}
      <header className="bg-[#0f0f12] border-b border-white/10 py-4 px-6 sticky top-0 z-30 shadow-lg">
        <div className="max-w-7xl mx-auto flex flex-col lg:flex-row justify-between items-stretch lg:items-center gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-9 h-9 bg-gradient-to-tr from-amber-500 to-yellow-250 rounded-lg shadow-[0_0_15px_rgba(245,158,11,0.35)] flex items-center justify-center text-slate-950">
              <BarChart3 className="h-5 w-5 stroke-[2.5]" />
            </div>
            <div>
              <h1 className="font-serif italic text-2xl tracking-tight text-white">
                Indus<span className="font-sans not-italic font-light text-amber-500">Terminal</span>
              </h1>
              <p className="text-[10px] text-white/40 font-mono uppercase tracking-widest mt-0.5">
                HISTORICAL EXCHANGE ENGINES • VER 2.4.0
              </p>
            </div>
          </div>

          {/* Search container & suggestion engine */}
          <div className="relative flex-1 max-w-md">
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/40 h-4.5 w-4.5" />
              <input
                type="text"
                value={searchQuery}
                id="stock-search-input"
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => setShowSearchDropdown(true)}
                placeholder="Search stocks (e.g. Reliance, TCS, HDFC, INFY...)"
                className="w-full bg-black/40 border border-white/10 rounded-xl pl-11 pr-10 py-2.5 font-mono text-amber-50 text-sm focus:outline-none focus:border-amber-500/50 focus:ring-2 focus:ring-amber-500/10 placeholder-white/20 transition-all"
              />
              {isSearching && (
                <RefreshCw className="absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-amber-500" />
              )}
            </div>

            {/* Suggestions drop down panel */}
            <AnimatePresence>
              {showSearchDropdown && (searchQuery.trim().length > 0 || searchResults.length > 0) && (
                <>
                  <div 
                    className="fixed inset-0 z-10" 
                    onClick={() => setShowSearchDropdown(false)} 
                  />
                  <motion.div 
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 10 }}
                    className="absolute top-full left-0 right-0 mt-2 bg-[#121216] rounded-xl shadow-2xl border border-white/10 z-20 max-h-80 overflow-y-auto"
                  >
                    <div className="p-2.5 border-b border-white/5 bg-white/[0.02] text-[10px] uppercase font-bold text-white/40 tracking-wider font-mono">
                      Query Results
                    </div>
                    {searchResults.length === 0 ? (
                      <div className="p-4 text-center text-white/40 text-xs font-mono">
                        {isSearching ? "SEARCHING..." : "NO INDIAN EQUITIES ENCOUNTERED"}
                      </div>
                    ) : (
                      searchResults.map((item) => (
                        <button
                          key={item.symbol}
                          id={`search-result-${item.symbol}`}
                          onClick={() => selectTicker(item)}
                          className="w-full text-left px-4 py-3 hover:bg-white/[0.03] flex items-center justify-between border-b border-white/[0.03] last:border-0 transition-colors"
                        >
                          <div>
                            <div className="font-mono font-bold text-amber-500 text-sm">{item.symbol}</div>
                            <div className="text-xs text-white/60 truncate max-w-[280px] font-sans font-medium">{item.name}</div>
                          </div>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${item.exchange === "NSE" ? "bg-amber-500/10 text-amber-500 border border-amber-500/20" : "bg-sky-500/10 text-sky-400 border border-sky-500/20"}`}>
                            {item.exchange}
                          </span>
                        </button>
                      ))
                    )}
                  </motion.div>
                </>
              )}
            </AnimatePresence>
          </div>
        </div>
      </header>

      {/* Primary Dashboard layout container */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 md:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
               {/* Left Hand Controls Sidebar: Presets & Filters */}
        <div className="lg:col-span-3 space-y-6">
          
          {/* Integrated Step-by-Step Configurator */}
          <div className="bg-[#0f0f12] rounded-2xl p-5 border border-white/10 shadow-2xl space-y-6 relative overflow-hidden">
            <div className="absolute top-0 left-0 w-full h-[3px] bg-gradient-to-r from-amber-500 to-yellow-400"></div>
            
            <div className="flex items-center gap-2.5 pb-2 border-b border-white/5">
              <SlidersHorizontal className="h-4.5 w-4.5 text-amber-500" />
              <h2 className="text-sm font-serif italic text-white">Stock Configurator</h2>
            </div>

            {/* STEP 1: Enter Stock Ticker or Name */}
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <span className="flex items-center justify-center w-5 h-5 rounded-full bg-amber-500/20 text-amber-500 text-[10px] font-bold font-mono">1</span>
                <label className="text-[11px] uppercase tracking-wider text-slate-350 font-bold font-sans">Enter Stock Name / Ticker</label>
              </div>

              <div className="relative">
                <input
                  type="text"
                  value={tickerInput}
                  onChange={(e) => {
                    setTickerInput(e.target.value);
                    setSearchQuery(e.target.value);
                    setShowSearchDropdown(true);
                  }}
                  onFocus={() => setShowSearchDropdown(true)}
                  placeholder="Type code or name (e.g. Reliance, AAPL)"
                  className="w-full bg-black/40 border border-white/10 rounded-xl pl-3.5 pr-10 py-2.5 font-mono text-amber-100 text-sm focus:outline-none focus:border-amber-500/50 focus:ring-2 focus:ring-amber-500/10 placeholder-white/20 transition-all cursor-text"
                />
                
                {/* Embedded quick check / loading indicator */}
                <div className="absolute right-3.5 top-1/2 -translate-y-1/2 flex items-center gap-1.5">
                  {isSearching ? (
                    <RefreshCw className="h-4 w-4 animate-spin text-amber-500" />
                  ) : (
                    <button 
                      onClick={() => {
                        if (tickerInput.trim()) {
                          setSelectedSymbol(tickerInput.toUpperCase().trim());
                        }
                      }}
                      title="Apply ticker" 
                      className="p-1 hover:bg-white/5 rounded text-amber-500 hover:text-amber-400 transition-colors"
                    >
                      <ArrowUpRight className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {/* Local floating autocomplete suggestion dropdown */}
                <AnimatePresence>
                  {showSearchDropdown && searchQuery.trim().length > 0 && (
                    <>
                      <div className="fixed inset-0 z-40" onClick={() => setShowSearchDropdown(false)} />
                      <motion.div 
                        initial={{ opacity: 0, y: 5 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 5 }}
                        className="absolute left-0 right-0 mt-1 bg-[#121216] rounded-xl shadow-2xl border border-white/10 z-50 max-h-56 overflow-y-auto divide-y divide-white/5"
                      >
                        {searchResults.length === 0 ? (
                          <div className="p-3.5 text-center text-white/40 text-[11px] font-mono">
                            {isSearching ? "Searching..." : "No matches found"}
                          </div>
                        ) : (
                          searchResults.map((item) => (
                            <button
                              key={item.symbol}
                              onClick={() => {
                                selectTicker(item);
                                setShowSearchDropdown(false);
                              }}
                              className="w-full text-left px-3.5 py-2.5 hover:bg-amber-500/5 flex items-center justify-between transition-colors text-xs cursor-pointer"
                            >
                              <div className="truncate pr-2">
                                <span className="font-mono font-bold text-amber-500">{item.symbol}</span>
                                <span className="text-white/60 ml-2 text-[11px] block truncate">{item.name}</span>
                              </div>
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-white/5 text-slate-300 uppercase shrink-0">
                                {item.exchange}
                              </span>
                            </button>
                          ))
                        )}
                      </motion.div>
                    </>
                  )}
                </AnimatePresence>
              </div>

              {/* Apply action hint */}
              <div className="flex justify-between items-center gap-2 pt-0.5">
                <span className="text-[10px] text-white/40 font-mono">Active Ticker: <b className="text-white font-bold">{selectedSymbol}</b></span>
                <button
                  onClick={() => {
                    if (tickerInput.trim()) {
                      setSelectedSymbol(tickerInput.toUpperCase().trim());
                    }
                  }}
                  className="px-3 py-1 bg-amber-500/10 border border-amber-500/20 rounded-lg text-[10px] font-mono font-bold text-amber-500 hover:bg-amber-500 hover:text-black transition-all cursor-pointer"
                >
                  Apply Stock
                </button>
              </div>
            </div>

            {/* STEP 2: Select Time Period */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <span className="flex items-center justify-center w-5 h-5 rounded-full bg-amber-500/20 text-amber-500 text-[10px] font-bold font-mono">2</span>
                <label className="text-[11px] uppercase tracking-wider text-slate-350 font-bold font-sans">Select Time Period</label>
              </div>
              
              <div className="grid grid-cols-5 gap-1">
                {RANGE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => handleRangeChange(opt.value)}
                    title={opt.label}
                    className={`py-1.5 rounded-lg text-[10px] font-bold font-mono cursor-pointer border text-center transition-all ${
                      selectedRange === opt.value
                      ? "bg-amber-500 border-amber-500 text-black font-extrabold shadow-[0_0_8px_rgba(245,158,11,0.2)]"
                      : "bg-white/[0.02] border-white/5 hover:bg-white/5 text-slate-400 hover:text-white"
                    }`}
                  >
                    {opt.value.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>

            {/* STEP 3: Select Time Frame */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <span className="flex items-center justify-center w-5 h-5 rounded-full bg-amber-500/20 text-amber-500 text-[10px] font-bold font-mono">3</span>
                <label className="text-[11px] uppercase tracking-wider text-slate-350 font-bold font-sans">Select Time Frame</label>
              </div>

              <div className="grid grid-cols-4 gap-1">
                {INTERVAL_OPTIONS.map((opt) => {
                  const compatible = isIntervalCompatible(selectedRange, opt.value);
                  return (
                    <button
                      key={opt.value}
                      onClick={() => setSelectedInterval(opt.value)}
                      title={`${opt.label} status`}
                      className={`py-1.5 rounded-lg text-[10px] font-bold font-mono cursor-pointer border text-center transition-all relative ${
                        selectedInterval === opt.value
                        ? "bg-white border-white text-black font-extrabold"
                        : compatible 
                          ? "bg-white/[0.02] border-white/5 hover:bg-white/5 text-slate-300 hover:text-white"
                          : "bg-white/[0.01]/30 border-white/[0.02] text-slate-600 hover:text-slate-500 border-dashed"
                      }`}
                    >
                      {opt.value.toUpperCase()}
                      {compatible && (
                        <span className="absolute top-0.5 right-0.5 w-1 h-1 bg-emerald-500 rounded-full" />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Adaptive tip text inside sidebar to educate the user elegantly */}
              <div className="mt-2 text-[9px] text-white/30 bg-white/[0.02] p-2.5 rounded-lg border border-white/5 leading-relaxed">
                <p>
                  💡 <b className="text-white/50">Recommendation:</b> Intraday bars like <b>5m/15m/30m</b> are only active for range duration <b className="text-amber-500/80">≤ 60 days</b>. Monthly ranges require Daily/Weekly resolutions.
                </p>
              </div>
            </div>
          </div>

          {/* Technical overlays analysis pane */}
          <div className="bg-[#0f0f12] rounded-2xl p-5 border border-white/5 shadow-2xl space-y-4">
            <div className="flex items-center gap-2.5 pb-2 border-b border-white/5">
              <SlidersHorizontal className="h-4 w-4 text-amber-500/80" />
              <h2 className="text-xs uppercase tracking-widest text-[#e2e2e4] font-bold">Chart Overlays</h2>
            </div>

            <div className="space-y-4">
              <label className="flex items-center gap-3 text-xs font-semibold text-slate-450 cursor-pointer hover:text-white transition-colors">
                <input
                  type="checkbox"
                  checked={showSMA20}
                  onChange={(e) => setShowSMA20(e.target.checked)}
                  className="h-4 w-4 bg-black/40 border-white/10 rounded focus:ring-amber-500 text-amber-500 cursor-pointer"
                />
                <span>SMA 20 <span className="text-[10px] text-sky-400 font-mono font-bold">(Cyan Line)</span></span>
              </label>

              <label className="flex items-center gap-3 text-xs font-semibold text-slate-450 cursor-pointer hover:text-white transition-colors">
                <input
                  type="checkbox"
                  checked={showEMA20}
                  onChange={(e) => setShowEMA20(e.target.checked)}
                  className="h-4 w-4 bg-black/40 border-white/10 rounded focus:ring-orange-500 text-orange-500 cursor-pointer"
                />
                <span>EMA 20 <span className="text-[10px] text-orange-400 font-mono font-bold">(Orange Line)</span></span>
              </label>

              <label className="flex items-center gap-3 text-xs font-semibold text-slate-450 cursor-pointer hover:text-white transition-colors">
                <input
                  type="checkbox"
                  checked={showSMA50}
                  id="overlay-sma50-checkbox"
                  onChange={(e) => setShowSMA50(e.target.checked)}
                  className="h-4 w-4 bg-black/40 border-white/10 rounded focus:ring-indigo-500 text-indigo-500 cursor-pointer"
                />
                <span>SMA 50 <span className="text-[10px] text-indigo-400 font-mono font-bold">(Indigo Line)</span></span>
              </label>
            </div>
          </div>

          {/* Quick presets shortcuts */}
          <div className="bg-[#0f0f12] rounded-2xl p-5 border border-white/5 shadow-2xl space-y-4">
            <div className="flex items-center gap-2.5 pb-2 border-b border-white/5">
              <Briefcase className="h-4 w-4 text-amber-500" />
              <h2 className="text-xs uppercase tracking-widest text-[#e2e2e4] font-bold font-sans">Quick Presets</h2>
            </div>
            
            <div className="space-y-3">
              <div>
                <span className="text-[10px] uppercase font-bold text-white/30 block mb-1">NSE Favorites</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {NSE_PRESETS.map((preset) => (
                    <button
                      key={preset.symbol}
                      onClick={() => {
                        setSelectedSymbol(preset.symbol);
                        setTickerInput(preset.symbol);
                      }}
                      className={`py-1.5 px-2 text-left rounded-lg transition-all cursor-pointer border ${
                        selectedSymbol === preset.symbol 
                        ? "bg-amber-500/10 border-amber-500/30 text-amber-500 font-bold font-mono" 
                        : "bg-white/[0.01] border-white/5 hover:bg-white/5 text-slate-400 hover:text-white"
                      }`}
                    >
                      <div className="text-[10px] font-mono font-bold">{preset.symbol.replace(".NS", "")}</div>
                      <div className="text-[8px] text-white/30 truncate font-sans font-medium">{preset.name}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="text-[10px] uppercase font-bold text-white/30 block mb-1">BSE Favorites</span>
                <div className="grid grid-cols-2 gap-1.5">
                  {BSE_PRESETS.map((preset) => (
                    <button
                      key={preset.symbol}
                      onClick={() => {
                        setSelectedSymbol(preset.symbol);
                        setTickerInput(preset.symbol);
                      }}
                      className={`py-1.5 px-2 text-left rounded-lg transition-all cursor-pointer border ${
                        selectedSymbol === preset.symbol 
                        ? "bg-amber-500/10 border-amber-500/30 text-amber-500 font-bold font-mono" 
                        : "bg-white/[0.01] border-white/5 hover:bg-white/5 text-slate-400 hover:text-white"
                      }`}
                    >
                      <div className="text-[10px] font-mono font-bold">{preset.symbol.replace(".BO", "")}</div>
                      <div className="text-[8px] text-white/30 truncate font-sans font-medium">{preset.name}</div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right main visualization panel */}
        <div className="lg:col-span-9 space-y-6">
          
          {/* Main Error state */}
          {errorMsg && (
            <div className="bg-rose-50 border-l-4 border-rose-500 p-4 rounded-xl flex items-start gap-3">
              <AlertCircle className="h-5 w-5 text-rose-500 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-bold text-rose-800">Fetch Operation Unsuccessful</h3>
                <p className="text-xs text-rose-700 font-medium mt-1">
                  {errorMsg}. Make sure you typed the correct ticker code or try switching current options (for BSE equivalents, symbols typically end in <code className="font-mono bg-rose-100 px-1 py-0.5 rounded">.BO</code>, for NSE they end in <code className="font-mono bg-rose-100 px-1 py-0.5 rounded">.NS</code>).
                </p>
              </div>
            </div>
          )}          {/* Real-time details card */}
          {stockMeta && (
            <div className="bg-[#0f0f12] rounded-2xl p-6 border border-white/5 shadow-2xl relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-amber-500/5 rounded-full blur-3xl pointer-events-none" />
              <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 relative z-10">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono font-extrabold text-sm bg-amber-500/10 py-1 px-3 rounded-lg text-amber-500 border border-amber-500/20 leading-none">
                      {stockMeta.symbol}
                    </span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded uppercase font-mono tracking-wider ${stockMeta.symbol.endsWith(".NS") ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20" : "bg-sky-500/10 text-sky-400 border border-sky-500/20"}`}>
                      {stockMeta.symbol.endsWith(".NS") ? "NSE India" : "BSE India"}
                    </span>
                    <span className="text-[10px] text-white/30 font-mono uppercase tracking-widest">{stockMeta.exchangeName} • {stockMeta.currency}</span>
                  </div>
                  <h2 className="text-2xl font-serif italic text-white mt-2.5">
                    {stockHistory.length > 0 && ([...NSE_PRESETS, ...BSE_PRESETS].find(s => s.symbol === stockMeta.symbol)?.name || stockMeta.symbol.replace(".NS", "").replace(".BO", ""))}
                  </h2>
                </div>

                <div className="text-left md:text-right">
                  <div className="text-[9px] text-white/40 font-mono uppercase tracking-widest">Regular Market Price</div>
                  <div className="flex items-baseline md:justify-end gap-1.5 mt-0.5">
                    <span className="text-3xl font-black font-mono text-white">
                      ₹{stockMeta.regularMarketPrice.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  <div className={`flex items-center md:justify-end font-mono text-xs font-bold mt-1 ${isPriceUp ? "text-emerald-400" : "text-rose-450"}`}>
                    {isPriceUp ? <TrendingUp className="h-4 w-4 mr-1" /> : <TrendingDown className="h-4 w-4 mr-1" />}
                    <span>{isPriceUp ? "+" : ""}{priceChange.toFixed(2)} ({isPriceUp ? "+" : ""}{priceChangePct.toFixed(2)}%)</span>
                  </div>
                </div>
              </div>

              {/* Dynamic status line metrics (High, Low, Total items) */}
              {metrics && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-6 pt-5 border-t border-white/5 relative z-10">
                  <div className="bg-white/[0.02] p-3.5 rounded-xl border border-white/5 font-mono">
                    <div className="text-[9px] text-white/30 font-mono uppercase tracking-wider">Selection High Price</div>
                    <div className="font-bold text-white text-sm mt-1">₹{metrics.highestClose.toLocaleString("en-IN")}</div>
                  </div>
                  <div className="bg-white/[0.02] p-3.5 rounded-xl border border-white/5 font-mono">
                    <div className="text-[9px] text-white/30 font-mono uppercase tracking-wider">Selection Low Price</div>
                    <div className="font-bold text-white text-sm mt-1">₹{metrics.lowestClose.toLocaleString("en-IN")}</div>
                  </div>
                  <div className="bg-white/[0.02] p-3.5 rounded-xl border border-white/5 font-mono">
                    <div className="text-[9px] text-white/30 font-mono uppercase tracking-wider">Mean Close</div>
                    <div className="font-bold text-white text-sm mt-1">₹{metrics.averageClose.toLocaleString("en-IN")}</div>
                  </div>
                  <div className="bg-white/[0.02] p-3.5 rounded-xl border border-white/5 font-mono">
                    <div className="text-[9px] text-white/30 font-mono uppercase tracking-wider">Timeline Return</div>
                    <span className={`font-bold text-sm mt-1 inline-block ${metrics.periodReturn >= 0 ? "text-emerald-400" : "text-rose-450"}`}>
                      {metrics.periodReturn >= 0 ? "+" : ""}{metrics.periodReturnPct}%
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}
            {/* Main Visual Tabs Controls */}
          <div className="bg-[#0d0d10] rounded-2xl border border-white/5 overflow-hidden shadow-2xl flex flex-col min-h-[480px]">
            
            {/* Tab selector header */}
            <div className="bg-[#0f0f12] border-b border-white/5 px-5 py-3 flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3">
              <div className="flex gap-1.5 flex-wrap">
                <button
                  onClick={() => setActiveTab("chart")}
                  className={`px-4-5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                    activeTab === "chart"
                    ? "bg-amber-500/10 border-amber-500/30 text-amber-500 shadow-[0_0_12px_rgba(245,158,11,0.05)] font-extrabold"
                    : "text-slate-400 border-transparent hover:bg-white/5 hover:text-white"
                  }`}
                >
                  Interactive Charts
                </button>
                <button
                  onClick={() => setActiveTab("table")}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                    activeTab === "table"
                    ? "bg-amber-500/10 border-amber-500/30 text-amber-500 shadow-[0_0_12px_rgba(245,158,11,0.05)] font-extrabold"
                    : "text-slate-400 border-transparent hover:bg-white/5 hover:text-white"
                  }`}
                >
                  Historical Data Grid
                </button>
                <button
                  onClick={() => setActiveTab("metrics")}
                  id="tab-btn-analysis"
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                    activeTab === "metrics"
                    ? "bg-amber-500/10 border-amber-500/30 text-amber-500 shadow-[0_0_12px_rgba(245,158,11,0.05)] font-extrabold"
                    : "text-slate-400 border-transparent hover:bg-white/5 hover:text-white"
                  }`}
                >
                  Statistical Analysis
                </button>
                <button
                  onClick={() => setActiveTab("emaConsole")}
                  id="tab-btn-ema-console"
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                    activeTab === "emaConsole"
                    ? "bg-amber-500/10 border-amber-500/30 text-amber-500 shadow-[0_0_12px_rgba(245,158,11,0.05)] font-extrabold"
                    : "text-slate-400 border-transparent hover:bg-white/5 hover:text-white"
                  }`}
                >
                  🔥 EMA Console
                </button>
                <button
                  onClick={() => setActiveTab("institutionalTrendScreener")}
                  id="tab-btn-institutional-trend-screener"
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                    activeTab === "institutionalTrendScreener"
                    ? "bg-amber-500/10 border-amber-500/30 text-amber-500 shadow-[0_0_12px_rgba(245,158,11,0.05)] font-extrabold"
                    : "text-slate-400 border-transparent hover:bg-white/5 hover:text-white"
                  }`}
                >
                  🏛️ Institutional Trend Screener
                </button>
                <button
                  onClick={() => setActiveTab("niftyPredictiveEngine")}
                  id="tab-btn-nifty-predictive-engine"
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                    activeTab === "niftyPredictiveEngine"
                    ? "bg-amber-500/10 border-amber-500/30 text-amber-500 shadow-[0_0_12px_rgba(245,158,11,0.05)] font-extrabold"
                    : "text-slate-400 border-transparent hover:bg-white/5 hover:text-white"
                  }`}
                >
                  🔮 Nifty Predictive Engine
                </button>

                <button
                  onClick={() => setActiveTab("roundingBottomScreener")}
                  id="tab-btn-rounding-bottom-screener"
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                    activeTab === "roundingBottomScreener"
                    ? "bg-amber-500/10 border-amber-500/30 text-amber-500 shadow-[0_0_12px_rgba(245,158,11,0.05)] font-extrabold"
                    : "text-slate-400 border-transparent hover:bg-white/5 hover:text-white"
                  }`}
                >
                  🥣 Rounding Bottom Screener
                </button>

                <button
                  onClick={() => setActiveTab("emaCrossoverScreener")}
                  id="tab-btn-ema-crossover-screener"
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                    activeTab === "emaCrossoverScreener"
                    ? "bg-amber-500/10 border-amber-500/30 text-amber-500 shadow-[0_0_12px_rgba(245,158,11,0.05)] font-extrabold"
                    : "text-slate-400 border-transparent hover:bg-white/5 hover:text-white"
                  }`}
                >
                  📈 EMA Combinatorics Screener
                </button>

                <button
                  onClick={() => setActiveTab("playbookScreener")}
                  id="tab-btn-playbook-screener"
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                    activeTab === "playbookScreener"
                    ? "bg-[#10b981]/15 border-[#10b981]/30 text-[#10b981] shadow-[0_0_12px_rgba(16,185,129,0.05)] font-extrabold"
                    : "text-slate-400 border-transparent hover:bg-white/5 hover:text-white"
                  }`}
                >
                  ⚡ AntiGravity Playbook
                </button>
              </div>

              {stockHistory.length > 0 && (
                <button
                  onClick={downloadCSV}
                  className="bg-amber-600 hover:bg-amber-500 text-black py-2 px-4.5 rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 shadow-lg shadow-amber-655/10 transition-all cursor-pointer active:scale-95"
                >
                  <Download className="h-4 w-4 stroke-[2.5]" />
                  <span>Download Historical CSV</span>
                </button>
              )}
            </div>

            {/* Content section */}
            <div className="p-6 flex-1 flex flex-col justify-center">
              {isLoading ? (
                <div className="flex flex-col items-center justify-center py-20 gap-3 font-mono">
                  <RefreshCw className="h-10 w-10 text-amber-500 animate-spin" />
                  <span className="text-xs font-bold text-white/50 tracking-wider">RETRIEVING EXCHANGE RECORDS...</span>
                </div>
              ) : stockHistory.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 text-center space-y-4">
                  <div className="bg-white/5 p-4 rounded-full text-amber-500/80 border border-white/5 shadow-inner">
                    <Activity className="h-8 w-8" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-white/80">No Datapoints Located</h3>
                    <p className="text-xs text-white/40 max-w-sm mt-1 leading-relaxed">
                      No historical values found for the selected timeframe. Try choosing a wider range like 1 Month (1MO) or 1 Year.
                    </p>
                  </div>
                </div>
              ) : (
                <AnimatePresence mode="wait">
                  {/* CHART VIEW TAB */}
                  {activeTab === "chart" && (
                    <motion.div 
                      key="chart-view"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="space-y-6 w-full flex-1 flex flex-col pt-2"
                    >
                      {/* Rounding Bottom Pattern Banner Highlight */}
                      {selectedRBCandidate && selectedRBCandidate.symbol === selectedSymbol && (
                        <div className="bg-[#14141b] border border-amber-500/35 rounded-2xl p-5 space-y-4 shadow-[0_8px_32px_rgba(245,158,11,0.08)] font-sans text-left">
                          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                            <div className="space-y-1.5 animate-fade-in">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="inline-flex h-2.5 w-2.5 rounded-full bg-amber-500 animate-pulse" />
                                <h4 className="text-xs font-black text-white uppercase tracking-wider">
                                  Rounding Bottom (Cup) Pattern Highlighted
                                </h4>
                                <span className="text-[10px] bg-amber-500/20 text-amber-500 py-0.5 px-2 rounded font-bold font-mono">
                                  {selectedRBCandidate.symbol}
                                </span>
                                <span className="text-[10px] bg-violet-500/20 text-violet-400 py-0.5 px-2 rounded font-bold font-mono">
                                  Fitting: {selectedRBCandidate.fittingAccuracy}% Match
                                </span>
                              </div>
                              <p className="text-[11px] text-white/50 leading-relaxed max-w-2xl">
                                Overlaying the mathematical fitting curve (<span className="text-amber-500 font-bold">yellow dashed arc</span>) over the active lookback window. Volume dryness ratio is <span className="text-amber-400 font-black font-mono">{selectedRBCandidate.volumeRatio}x</span>.
                              </p>
                            </div>
                            <button
                              onClick={() => setSelectedRBCandidate(null)}
                              className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 hover:text-amber-400 text-white font-black text-[10px] uppercase border border-white/10 transition-all cursor-pointer whitespace-nowrap self-end md:self-center active:scale-95"
                            >
                              Clear Overlay
                            </button>
                          </div>

                          {/* Pattern Landmark Prices Detail cards */}
                          {rbDates && (
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 border-t border-white/5">
                              {/* Left Lip Start */}
                              <div className="bg-black/40 rounded-xl p-3 border border-sky-500/15 flex flex-col justify-between hover:border-sky-505/30 transition-all">
                                <span className="text-[9px] text-sky-400 uppercase font-black tracking-widest font-mono">1. Left Lip Peak (Start)</span>
                                <div className="flex justify-between items-baseline mt-2">
                                  <span className="text-lg font-black text-white font-mono tracking-tight">₹{rbDates.startPrice.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                  <span className="text-[9px] text-white/30 font-mono font-bold bg-white/5 px-1.5 py-0.5 rounded">{rbDates.startDate}</span>
                                </div>
                                <span className="text-[9px] text-white/40 mt-1.5 leading-snug">The initial swing high where the cup rounded shape begins downwards.</span>
                              </div>

                              {/* Cup Bottom */}
                              <div className="bg-black/40 rounded-xl p-3 border border-violet-500/15 flex flex-col justify-between hover:border-violet-505/30 transition-all">
                                <span className="text-[9px] text-violet-400 uppercase font-black tracking-widest font-mono">2. Cup Bottom (Trough)</span>
                                <div className="flex justify-between items-baseline mt-2">
                                  <span className="text-lg font-black text-rose-400 font-mono tracking-tight">₹{rbDates.bottomPrice.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                  <span className="text-[9px] text-white/30 font-mono font-bold bg-white/5 px-1.5 py-0.5 rounded">{rbDates.bottomDate}</span>
                                </div>
                                <span className="text-[9px] text-white/40 mt-1.5 leading-snug">Maximum consolidation depth point (peak accumulation floor price).</span>
                              </div>

                              {/* Breakout Peak */}
                              <div className="bg-black/40 rounded-xl p-3 border border-emerald-500/15 flex flex-col justify-between hover:border-emerald-505/30 transition-all">
                                <span className="text-[9px] text-emerald-400 uppercase font-black tracking-widest font-mono">3. Right Breakout / Current</span>
                                <div className="flex justify-between items-baseline mt-2">
                                  <span className="text-lg font-black text-emerald-400 font-mono tracking-tight">₹{rbDates.endPrice.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                  <span className="text-[9px] text-white/30 font-mono font-bold bg-white/5 px-1.5 py-0.5 rounded">{rbDates.endDate}</span>
                                </div>
                                <span className="text-[9px] text-white/40 mt-1.5 leading-snug">Breakout reference height matched with the cup's left boundary lip.</span>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Price composite chart with overlay */}
                      <div className="h-[340px] w-full" id="stock-recharts-container">
                        <ResponsiveContainer width="100%" height="100%">
                          <ComposedChart
                            data={chartDataWithParabola}
                            margin={{ top: 20, right: 15, left: -15, bottom: 5 }}
                          >
                            <defs>
                              <linearGradient id="colorClose" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.25} />
                                <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.0} />
                              </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(255, 255, 255, 0.04)" />
                            <XAxis 
                              dataKey="date" 
                              stroke="#6b6b76" 
                              fontSize={10} 
                              fontWeight={500}
                              tickLine={false} 
                              axisLine={false}
                              dy={10}
                            />
                            <YAxis 
                              stroke="#8e8e9c" 
                              fontSize={10} 
                              fontWeight={600}
                              tickLine={false} 
                              axisLine={false}
                              dx={-5}
                              domain={[
                                (dataMin: number) => {
                                  if (dataMin === undefined || isNaN(dataMin)) return "auto";
                                  // Add nice 12% headroom and footroom to prevent chart line clashing with container edges
                                  return Math.floor(dataMin * 0.88);
                                },
                                (dataMax: number) => {
                                  if (dataMax === undefined || isNaN(dataMax)) return "auto";
                                  return Math.ceil(dataMax * 1.12);
                                }
                              ]}
                              tickFormatter={(val) => `₹${val.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`}
                            />
                            <Tooltip
                              contentStyle={{ 
                                backgroundColor: "#111115", 
                                border: "1px solid rgba(255, 255, 255, 0.08)", 
                                borderRadius: "12px",
                                padding: "12px",
                                boxShadow: "0 10px 25px -5px rgba(0,0,0,0.5)"
                              }}
                              itemStyle={{ color: "#e2e2e4", fontSize: "12px", fontWeight: 600 }}
                              labelStyle={{ color: "#f59e0b", fontSize: "11px", fontWeight: 700, marginBottom: "4px" }}
                              formatter={(value: any, name: string) => {
                                if (name === "Close Price") return [`₹${Number(value).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`, "Close"];
                                return [`₹${Number(value).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`, name];
                              }}
                            />
                            <Area 
                              type="monotone" 
                              name="Close Price" 
                              dataKey="close" 
                              stroke="#f59e0b" 
                              strokeWidth={2.5} 
                              fillOpacity={1} 
                              fill="url(#colorClose)" 
                            />
                            
                            {/* Overlay lines of indicators */}
                            {showSMA20 && (
                              <Line 
                                type="monotone" 
                                dataKey="sma20" 
                                stroke="#38bdf8" 
                                name="SMA 20" 
                                strokeWidth={1.5} 
                                dot={false} 
                              />
                            )}
                            {showEMA20 && (
                              <Line 
                                type="monotone" 
                                dataKey="ema20" 
                                stroke="#f97316" 
                                name="EMA 20" 
                                strokeWidth={1.5} 
                                dot={false} 
                              />
                            )}
                            {showSMA50 && (
                              <Line 
                                type="monotone" 
                                dataKey="sma50" 
                                stroke="#818cf8" 
                                name="SMA 50" 
                                strokeWidth={1.5} 
                                dot={false} 
                              />
                            )}

                            {/* Rounding bottom parabolic fit line */}
                            {selectedRBCandidate && selectedRBCandidate.symbol === selectedSymbol && (
                              <Line 
                                type="monotone" 
                                dataKey="rbParabola" 
                                stroke="#f59e0b" 
                                name="Fitted Parabolic Arc" 
                                strokeWidth={3} 
                                strokeDasharray="4 4" 
                                dot={false} 
                                activeDot={{ r: 6 }} 
                              />
                            )}

                            {/* Highlight reference markers */}
                            {rbDates && (
                              <>
                                <ReferenceLine 
                                  x={rbDates.startDate} 
                                  stroke="#38bdf8" 
                                  strokeDasharray="4 4" 
                                  strokeWidth={1.5}
                                  label={{ 
                                    value: `Lip Start (₹${rbDates.startPrice.toFixed(0)})`, 
                                    fill: "#38bdf8", 
                                    fontSize: 10, 
                                    fontWeight: "bold",
                                    position: "insideTopLeft",
                                    offset: 15
                                  }} 
                                />
                                <ReferenceLine 
                                  x={rbDates.bottomDate} 
                                  stroke="#a78bfa" 
                                  strokeDasharray="4 4" 
                                  strokeWidth={1.5}
                                  label={{ 
                                    value: `Bottom (₹${rbDates.bottomPrice.toFixed(0)})`, 
                                    fill: "#a78bfa", 
                                    fontSize: 10, 
                                    fontWeight: "bold",
                                    position: "insideBottomLeft",
                                    offset: 15
                                  }} 
                                />
                                <ReferenceLine 
                                  x={rbDates.endDate} 
                                  stroke="#e11d48" 
                                  strokeDasharray="4 4" 
                                  strokeWidth={1.5}
                                  label={{ 
                                    value: `Breakout (₹${rbDates.endPrice.toFixed(0)})`, 
                                    fill: "#e11d48", 
                                    fontSize: 10, 
                                    fontWeight: "bold",
                                    position: "insideTopRight",
                                    offset: 15
                                  }} 
                                />
                              </>
                            )}
                          </ComposedChart>
                        </ResponsiveContainer>
                      </div>

                      {/* Secondary Volume analysis panel below */}
                      <div className="space-y-2 mt-4 pt-4 border-t border-white/5">
                        <div className="flex justify-between items-center text-[10px] font-mono uppercase tracking-widest text-white/40">
                          <span>Volume Activity</span>
                          <span>Avg Vol: {(metrics?.totalVolume ? Math.round(metrics.totalVolume / stockHistory.length) : 0).toLocaleString("en-IN")} shares</span>
                        </div>
                        <div className="h-[90px] w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <ComposedChart
                              data={stockHistory}
                              margin={{ top: 5, right: 10, left: -20, bottom: 0 }}
                            >
                              <XAxis dataKey="date" hide={true} />
                              <YAxis 
                                stroke="#6b6b76" 
                                fontSize={9} 
                                fontWeight={500}
                                tickLine={false} 
                                axisLine={false}
                                domain={["auto", "auto"]}
                                tickFormatter={(val) => val >= 10000000 ? `${(val/10000000).toFixed(1)}Cr` : val >= 100000 ? `${(val/100000).toFixed(1)}L` : val}
                              />
                              <Tooltip
                                contentStyle={{ 
                                  backgroundColor: "#111115", 
                                  border: "1px solid rgba(255, 255, 255, 0.08)", 
                                  borderRadius: "12px",
                                  padding: "8px"
                                }}
                                itemStyle={{ color: "#e2e2e4", fontSize: "11px", fontWeight: 600 }}
                                labelStyle={{ color: "#888892", fontSize: "10px", fontWeight: 700 }}
                              />
                              <Bar 
                                dataKey="volume" 
                                name="Trade Volume" 
                                fill="rgba(245, 158, 11, 0.25)" 
                                radius={[4, 4, 0, 0]} 
                              />
                            </ComposedChart>
                          </ResponsiveContainer>
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {/* DATA GRID TABLE VIEW TAB */}
                  {activeTab === "table" && (
                    <motion.div 
                      key="table-view"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="space-y-4"
                    >
                      <div className="overflow-x-auto rounded-xl border border-white/5">
                        <table className="w-full text-sm text-left text-slate-300">
                          <thead className="text-[10px] text-white/40 uppercase bg-white/[0.02] border-b border-white/5 font-mono tracking-wider">
                            <tr>
                              <th scope="col" className="px-5 py-3 font-semibold text-white/70">Date/Time</th>
                              <th scope="col" className="px-5 py-3 font-semibold text-white/70 text-right">Open (₹)</th>
                              <th scope="col" className="px-5 py-3 font-semibold text-white/70 text-right">High (₹)</th>
                              <th scope="col" className="px-5 py-3 font-semibold text-white/70 text-right">Low (₹)</th>
                              <th scope="col" className="px-5 py-3 font-semibold text-white/70 text-right">Close (₹)</th>
                              <th scope="col" className="px-5 py-3 font-semibold text-white/70 text-right">Volume</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/[0.04] bg-transparent">
                            {paginatedHistory.map((point) => {
                              const dayGain = point.close - point.open;
                              const isDayUp = dayGain >= 0;
                              return (
                                <tr key={point.timestamp} className="hover:bg-white/[0.02] transition-colors">
                                  <td className="px-5 py-3.5 font-medium text-white/70 whitespace-nowrap">{point.date}</td>
                                  <td className="px-5 py-3.5 text-right font-mono font-medium">₹{point.open.toFixed(2)}</td>
                                  <td className="px-5 py-3.5 text-right font-mono text-emerald-400 font-medium">₹{point.high.toFixed(2)}</td>
                                  <td className="px-5 py-3.5 text-right font-mono text-rose-450 font-medium">₹{point.low.toFixed(2)}</td>
                                  <td className={`px-5 py-3.5 text-right font-mono font-bold ${isDayUp ? "text-emerald-400" : "text-rose-450"}`}>
                                    ₹{point.close.toFixed(2)}
                                  </td>
                                  <td className="px-5 py-3.5 text-right font-mono text-white/40 font-medium">
                                    {point.volume.toLocaleString("en-IN")}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {/* Pagination buttons */}
                      {totalPages > 1 && (
                        <div className="flex items-center justify-between pt-2">
                          <span className="text-xs text-white/40 font-medium">
                            Showing page <strong className="text-[#e2e2e4] font-bold">{currentPage}</strong> of <strong className="text-[#e2e2e4] font-bold">{totalPages}</strong> ({stockHistory.length} records)
                          </span>
                          <div className="flex gap-1.5">
                            <button
                              disabled={currentPage === 1}
                              onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                              className="p-2 border border-white/10 hover:border-white/20 disabled:opacity-30 rounded-lg text-white disabled:hover:border-white/10 transition-all cursor-pointer bg-white/[0.02]"
                            >
                              <ChevronLeft className="h-4 w-4" />
                            </button>
                            <button
                              disabled={currentPage === totalPages}
                              onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                              className="p-2 border border-white/10 hover:border-white/20 disabled:opacity-30 rounded-lg text-white disabled:hover:border-white/10 transition-all cursor-pointer bg-white/[0.02]"
                            >
                              <ChevronRight className="h-4 w-4" />
                            </button>
                          </div>
                        </div>
                      )}
                    </motion.div>
                  )}

                  {/* STATISTICAL ANALYSIS VIEW TAB */}
                  {activeTab === "metrics" && metrics && (
                    <motion.div 
                      key="metrics-view"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="grid grid-cols-1 md:grid-cols-2 gap-6"
                    >
                      {/* Left: General summary stats */}
                      <div className="bg-white/[0.02] rounded-2xl p-5 border border-white/5 flex flex-col justify-between space-y-4">
                        <h3 className="text-sm font-bold text-white pb-3 border-b border-white/5 flex items-center gap-2">
                          <Calculator className="h-4.5 w-4.5 text-amber-500" />
                          <span>Historical Stats Summary</span>
                        </h3>
                        
                        <div className="space-y-3.5 mt-2 flex-1 font-mono">
                          <div className="flex justify-between items-baseline">
                            <span className="text-xs text-white/40 font-sans">Mean Close Price:</span>
                            <span className="font-bold text-white text-sm">₹{metrics.averageClose.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
                          </div>
                          <div className="flex justify-between items-baseline">
                            <span className="text-xs text-white/40 font-sans">Standard Deviation:</span>
                            <span className="font-bold text-white text-sm">₹{metrics.stdDev.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
                          </div>
                          <div className="flex justify-between items-baseline">
                            <span className="text-xs text-white/40 font-sans">Timeframe High Value:</span>
                            <span className="font-bold text-emerald-400 text-sm">₹{metrics.highestClose.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
                          </div>
                          <div className="flex justify-between items-baseline">
                            <span className="text-xs text-white/40 font-sans">Timeframe Low Value:</span>
                            <span className="font-bold text-rose-450 text-sm">₹{metrics.lowestClose.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
                          </div>
                          <div className="flex justify-between items-baseline">
                            <span className="text-xs text-white/40 font-sans">Volatile Price Spread:</span>
                            <span className="font-bold text-white text-sm">₹{(metrics.highestClose - metrics.lowestClose).toFixed(2)}</span>
                          </div>
                        </div>

                        <div className="bg-[#0f0f12] rounded-xl p-3.5 border border-white/5 text-[11px] text-slate-400 leading-relaxed">
                          <strong>Standard Deviation (Volatility)</strong> indicates typical variance offsets from mean close. Elevated volatility implies wider price swings throughout the chosen scale.
                        </div>
                      </div>

                      {/* Right: Technical review summary info */}
                      <div className="bg-white/[0.02] rounded-2xl p-5 border border-white/5 flex flex-col justify-between space-y-4">
                        <h3 className="text-sm font-bold text-white pb-3 border-b border-white/5 flex items-center gap-2">
                          <Activity className="h-4.5 w-4.5 text-amber-500" />
                          <span>Technical Assessment</span>
                        </h3>

                        <div className="space-y-4 mt-2 flex-1">
                          <div className="bg-[#0f0f12] rounded-xl p-4 border border-white/5">
                            <div className="text-xs font-bold text-white/75 font-sans mb-3">Moving Average Feed (Current Interval)</div>
                            <div className="grid grid-cols-2 gap-4">
                              <div>
                                <span className="text-[10px] text-white/30 font-bold block uppercase font-mono tracking-wider">SMA 20 Value</span>
                                <span className="font-mono font-bold text-white text-xs">
                                  {stockHistory[stockHistory.length - 1]?.sma20 ? `₹${(stockHistory[stockHistory.length - 1].sma20 || 0).toLocaleString("en-IN")}` : "N/A"}
                                </span>
                              </div>
                              <div>
                                <span className="text-[10px] text-white/30 font-bold block uppercase font-mono tracking-wider">EMA 20 Value</span>
                                <span className="font-mono font-bold text-white text-xs">
                                  {stockHistory[stockHistory.length - 1]?.ema20 ? `₹${(stockHistory[stockHistory.length - 1].ema20 || 0).toLocaleString("en-IN")}` : "N/A"}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="space-y-1.5">
                            <div className="text-[10px] font-bold text-[#888892] uppercase font-mono tracking-wider">Analysis Findings</div>
                            <div className="text-xs text-slate-300 font-sans leading-relaxed">
                              {(() => {
                                const latest = stockHistory[stockHistory.length - 1];
                                if (!latest) return "Calculating...";
                                if (latest.sma20 && latest.close > (latest.sma20 || 0)) {
                                  return `Equities are currently trading ABOVE the 20-period Simple Moving Average (₹${latest.sma20}), signaling structural bullish momentum.`;
                                } else if (latest.sma20) {
                                  return `Equities are currently trading BELOW the 20-period Simple Moving Average (₹${latest.sma20}), signaling structural short-term bearishness.`;
                                }
                                return "Please load a wider timeframe range to see detailed technical findings.";
                              })()}
                            </div>
                          </div>
                        </div>

                        <div className="bg-[#0f0f12] rounded-xl p-3.5 border border-white/5 text-[11px] text-slate-400/80 leading-relaxed leading-relaxed font-sans mt-auto">
                          * Indicators are compiled strictly through statistical calculations and should not be construed as investment recommendations or financial advice.
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {activeTab === "emaConsole" && (
                    <motion.div
                      key="ema-console-view"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 10 }}
                      className="space-y-6 w-full text-left"
                    >
                      {/* Setup Header & Parameters Card */}
                      <div className="bg-white/[0.02] rounded-2xl p-5 border border-white/5 space-y-5">
                        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b border-white/5 pb-4">
                          <div>
                            <h3 className="text-sm font-bold text-white flex items-center gap-2">
                              <SlidersHorizontal className="h-4.5 w-4.5 text-amber-500" />
                              <span className="font-sans">EMA Strategy Simulator (Backtest Console)</span>
                            </h3>
                            <p className="text-[11px] text-white/40 mt-1">
                              Configure capital sizes and select which EMAs to generate crossover pairings from (Min 2 required).
                            </p>
                          </div>
                          
                          {/* Starting Capital config */}
                          <div className="flex items-center gap-3">
                            <label className="text-xs text-white/60 font-mono">Starting Capital:</label>
                            <div className="relative">
                              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-amber-500">₹</span>
                              <input
                                type="number"
                                value={backtestCapital}
                                onChange={(e) => setBacktestCapital(Math.max(100, Number(e.target.value)))}
                                className="bg-black/60 border border-white/10 rounded-xl pl-6 pr-3 py-2 font-mono text-xs text-white focus:outline-none focus:border-amber-500 w-36"
                              />
                            </div>
                          </div>
                        </div>

                        {/* EMA Inclusions selection pills */}
                        <div className="space-y-2.5">
                          <label className="text-[10px] uppercase tracking-wider text-white/40 font-bold font-mono">Include EMAs in Combos:</label>
                          <div className="flex flex-wrap gap-2">
                            {[5, 9, 10, 13, 20, 21, 50, 100, 200].map((ema) => {
                              const isIncluded = selectedEMAInclusions.includes(ema);
                              return (
                                <button
                                  key={ema}
                                  onClick={() => {
                                    if (isIncluded) {
                                      if (selectedEMAInclusions.length > 2) {
                                        setSelectedEMAInclusions(selectedEMAInclusions.filter((v) => v !== ema));
                                      }
                                    } else {
                                      setSelectedEMAInclusions([...selectedEMAInclusions, ema]);
                                    }
                                  }}
                                  className={`py-1.5 px-3.5 rounded-xl text-xs font-mono font-bold transition-all border flex items-center gap-1.5 cursor-pointer ${
                                    isIncluded
                                      ? "bg-amber-500/15 border-amber-500/40 text-amber-500"
                                      : "bg-white/[0.01] border-white/5 text-white/40 hover:bg-white/5 hover:text-white/70"
                                  }`}
                                >
                                  {isIncluded && <span className="w-1.5 h-1.5 bg-amber-500 rounded-full" />}
                                  {ema} EMA
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Action triggers */}
                        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pt-2">
                          <div className="text-[11px] text-white/30 italic font-sans">
                            💡 Generates <b className="text-white/60 font-bold">{(selectedEMAInclusions.length * (selectedEMAInclusions.length - 1)) / 2}</b> backtest pairings. All crossovers execute buys on Golden Cross and sells on Death Cross.
                          </div>
                          <button
                            onClick={runBacktestAllCombinations}
                            disabled={isBacktesting || selectedEMAInclusions.length < 2 || stockHistory.length === 0}
                            className="bg-amber-500 hover:bg-amber-400 disabled:opacity-30 text-black py-2.5 px-6 rounded-xl text-xs font-black flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20 transition-all cursor-pointer select-none active:scale-[0.98] w-full sm:w-auto"
                          >
                            {isBacktesting ? (
                              <>
                                <RefreshCw className="h-4 w-4 animate-spin" />
                                <span>SIMULATING COMBOS...</span>
                              </>
                            ) : (
                              <>
                                <Play className="h-4 w-4 fill-current stroke-[2.5]" />
                                <span>TEST (RUN SIMULATION)</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      {/* Backtest Output section */}
                      {backtestResults.length > 0 ? (
                        <div className="space-y-6">
                          <div className="bg-white/[0.02] rounded-2xl border border-white/5 overflow-hidden">
                            <div className="px-5 py-4 bg-white/[0.01] border-b border-white/5 flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3">
                              <div>
                                <h4 className="text-xs font-bold text-white uppercase tracking-wider font-mono">Strategy Performance Board</h4>
                                <p className="text-[10px] text-white/30 mt-0.5 font-sans">Showing all combinations backtested on current resolution ({selectedRange}/{selectedInterval}), sorted by descending Net Return.</p>
                              </div>
                              <span className="text-[10px] font-mono text-amber-500 bg-amber-500/10 py-1 px-2.5 rounded-lg font-bold border border-amber-500/15 text-center">
                                {backtestResults.length} pairings simulated
                              </span>
                            </div>

                            <div className="overflow-x-auto">
                              <table className="w-full text-sm text-left text-slate-300">
                                <thead className="text-[9px] text-white/40 uppercase bg-white/[0.01] border-b border-white/5 font-mono tracking-wider">
                                  <tr>
                                    <th scope="col" className="px-5 py-3 font-semibold text-white/50 text-center">Rank</th>
                                    <th scope="col" className="px-5 py-3 font-semibold text-white/50">Crossover Pairing</th>
                                    <th scope="col" className="px-5 py-3 font-semibold text-white/50 text-right">Trades</th>
                                    <th scope="col" className="px-5 py-3 font-semibold text-white/50 text-right">Win Rate</th>
                                    <th scope="col" className="px-5 py-3 font-semibold text-white/50 text-right">Profit Factor</th>
                                    <th scope="col" className="px-5 py-3 font-semibold text-white/50 text-right">Total Profit (INR)</th>
                                    <th scope="col" className="px-5 py-3 font-semibold text-white/50 text-center">Net Return</th>
                                    <th scope="col" className="px-5 py-3 font-semibold text-white/50 text-center">Action</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-white/[0.03] bg-transparent font-mono text-xs">
                                  {backtestResults.map((res, index) => {
                                    const isProfitable = res.totalProfitInRupees >= 0;
                                    const isSelected = selectedBacktestPair?.fast === res.fast && selectedBacktestPair?.slow === res.slow;
                                    
                                    return (
                                      <tr 
                                        key={`${res.fast}-${res.slow}`} 
                                        className={`hover:bg-white/[0.03] transition-colors cursor-pointer ${
                                          isSelected ? "bg-amber-500/[0.03] border-l-2 border-amber-500" : ""
                                        }`}
                                        onClick={() => setSelectedBacktestPair(res)}
                                      >
                                        {/* Rank */}
                                        <td className="px-5 py-3.5 text-center font-bold text-white/50 text-xs">
                                          {index === 0 ? (
                                            <span className="bg-gradient-to-r from-amber-500 to-yellow-400 text-black px-1.5 py-0.5 rounded text-[10px] uppercase font-serif italic">#1 Best</span>
                                          ) : `#${index + 1}`}
                                        </td>
                                        
                                        {/* Pairs */}
                                        <td className="px-5 py-3.5 whitespace-nowrap">
                                          <div className="flex items-center gap-1.5">
                                            <span className="text-amber-400 font-bold">{res.fast} EMA</span>
                                            <span className="text-white/30 text-[10px] font-sans">×</span>
                                            <span className="text-purple-400 font-bold">{res.slow} EMA</span>
                                          </div>
                                        </td>
                                        
                                        {/* Trades */}
                                        <td className="px-5 py-3.5 text-right font-bold text-white/80">
                                          {res.totalTrades}
                                        </td>
                                        
                                        {/* Win Rate */}
                                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                                          <div className="inline-flex flex-col items-end">
                                            <span className="font-bold text-white/80">{res.winRate}%</span>
                                            {res.totalTrades > 0 && (
                                              <div className="w-12 h-1 bg-white/5 rounded-full mt-1 overflow-hidden">
                                                <div 
                                                  className="h-full bg-amber-500" 
                                                  style={{ width: `${res.winRate}%` }}
                                                />
                                              </div>
                                            )}
                                          </div>
                                        </td>
                                        
                                        {/* Profit Factor */}
                                        <td className="px-5 py-3.5 text-right font-bold">
                                          <span className={`px-1.5 py-0.5 rounded text-[10px] ${
                                            res.profitFactor >= 1.8 
                                              ? "bg-emerald-500/10 text-emerald-450" 
                                              : res.profitFactor >= 1.0 
                                                ? "bg-amber-500/10 text-amber-500" 
                                                : "bg-rose-500/10 text-rose-450"
                                          }`}>
                                            {res.profitFactor === 99.9 ? "∞" : res.profitFactor.toFixed(2)}
                                          </span>
                                        </td>
                                        
                                        {/* Profit INR */}
                                        <td className={`px-5 py-3.5 text-right font-extrabold ${isProfitable ? "text-emerald-400" : "text-rose-450"}`}>
                                          {isProfitable ? "+" : ""}₹{res.totalProfitInRupees.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                                        </td>
                                        
                                        {/* Net Return Percentage */}
                                        <td className="px-5 py-3.5 text-center">
                                          <span className={`inline-block px-2 py-0.5 text-[10px] font-bold rounded-lg ${
                                            isProfitable 
                                              ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/10" 
                                              : "bg-rose-500/10 text-rose-450 border border-rose-500/10"
                                          }`}>
                                            {isProfitable ? "+" : ""}{res.netProfitPercent}%
                                          </span>
                                        </td>

                                        {/* Action */}
                                        <td className="px-5 py-3.5 text-center whitespace-nowrap">
                                          <button
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              setSelectedBacktestPair(isSelected ? null : res);
                                            }}
                                            className={`text-[10px] font-sans font-bold px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                                              isSelected 
                                                ? "bg-amber-500 text-black font-extrabold" 
                                                : "bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white"
                                            }`}
                                          >
                                            {isSelected ? "Hide Trades" : "View Trades"}
                                          </button>
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          </div>

                          {/* Selected Strategy Individual Trades Drawer */}
                          <AnimatePresence mode="wait">
                            {selectedBacktestPair ? (
                              <motion.div
                                initial={{ opacity: 0, height: 0 }}
                                animate={{ opacity: 1, height: "auto" }}
                                exit={{ opacity: 0, height: 0 }}
                                className="bg-[#0f0f12] rounded-2xl border border-white/5 p-5 space-y-4 text-left"
                              >
                                <div className="flex justify-between items-center border-b border-white/5 pb-3">
                                  <div className="flex items-center gap-2">
                                    <span className="flex items-center justify-center w-5 h-5 rounded-full bg-amber-500/15 text-amber-500 text-[10px] font-bold font-mono">✓</span>
                                    <h4 className="text-xs font-bold text-white uppercase tracking-wider font-mono">
                                      Chronological Transaction Ledger: {selectedBacktestPair.fast} EMA & {selectedBacktestPair.slow} EMA
                                    </h4>
                                  </div>
                                  <button
                                    onClick={() => setSelectedBacktestPair(null)}
                                    className="text-[10px] font-mono text-white/40 hover:text-white/80 uppercase px-2 py-1 rounded hover:bg-white/5 transition-colors cursor-pointer"
                                  >
                                    ✖ Close Log
                                  </button>
                                </div>

                                {selectedBacktestPair.trades.length === 0 ? (
                                  <div className="text-center py-8 font-mono text-[11px] text-white/30">
                                    No crossover transactions were triggered during this historical timeframe.
                                  </div>
                                ) : (
                                  <div className="overflow-x-auto rounded-xl border border-white/5">
                                    <table className="w-full text-xs text-left text-slate-350 font-mono">
                                      <thead className="text-[10px] text-white/40 uppercase bg-white/[0.02] border-b border-white/5">
                                        <tr>
                                          <th className="px-4 py-2.5">Trade #</th>
                                          <th className="px-4 py-2.5">Position Type</th>
                                          <th className="px-4 py-2.5">Entry Date/Time</th>
                                          <th className="px-4 py-2.5 text-right font-semibold">Entry Price</th>
                                          <th className="px-4 py-2.5">Exit Date/Time</th>
                                          <th className="px-4 py-2.5 text-right font-semibold">Exit Price</th>
                                          <th className="px-4 py-2.5 text-right font-semibold">Gain/Loss (%)</th>
                                          <th className="px-4 py-2.5 text-right font-semibold">P&L Amount (INR)</th>
                                          <th className="px-4 py-2.5 text-right font-semibold">End Capital</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-white/[0.02] bg-transparent">
                                        {selectedBacktestPair.trades.map((trade, idx) => {
                                          const isTradeUp = trade.profitAmount >= 0;
                                          return (
                                            <tr key={idx} className="hover:bg-white/[0.01] transition-colors">
                                              <td className="px-4 py-3 font-bold text-white/30">T-{idx + 1}</td>
                                              <td className="px-4 py-3">
                                                <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold tracking-wider ${
                                                  trade.type.includes("OPEN") 
                                                    ? "bg-purple-500/10 text-purple-400 border border-purple-500/10" 
                                                    : "bg-emerald-500/10 text-emerald-400 border border-emerald-500/10 font-black"
                                                }`}>
                                                  {trade.type}
                                                </span>
                                              </td>
                                              <td className="px-4 py-3 text-white/60">{trade.entryDate}</td>
                                              <td className="px-4 py-3 text-right text-white/80 font-bold">₹{trade.entryPrice.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                                              <td className="px-4 py-3 text-white/60">{trade.exitDate}</td>
                                              <td className="px-4 py-3 text-right text-white/80 font-bold">₹{trade.exitPrice.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                                              <td className={`px-4 py-3 text-right font-bold ${isTradeUp ? "text-emerald-450" : "text-rose-450"}`}>
                                                {isTradeUp ? "+" : ""}{trade.profitPercent}%
                                              </td>
                                              <td className={`px-4 py-3 text-right font-extrabold ${isTradeUp ? "text-emerald-450" : "text-rose-450"}`}>
                                                {isTradeUp ? "+" : ""}₹{trade.profitAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                                              </td>
                                              <td className="px-4 py-3 text-right text-white/50 font-bold font-mono">
                                                ₹{trade.capitalAfter.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                                              </td>
                                            </tr>
                                          );
                                        })}
                                      </tbody>
                                    </table>
                                  </div>
                                )}
                              </motion.div>
                            ) : (
                              <div className="bg-white/[0.01] rounded-2xl border border-dashed border-white/5 p-5 text-center font-mono text-[10px] text-white/30 leading-relaxed font-sans">
                                💡 Tip: Click on any combination row's "View Trades" button to display its complete historical ledger.
                              </div>
                            )}
                          </AnimatePresence>
                        </div>
                      ) : (
                        <div className="bg-white/[0.01] rounded-2xl p-8 text-center border border-white/5 flex flex-col items-center justify-center space-y-4 py-16">
                          <div className="p-4 bg-white/5 text-amber-500 rounded-full border border-white/5">
                            <Calculator className="h-6 w-6" />
                          </div>
                          <div>
                            <h4 className="text-sm font-bold text-white/80 font-sans">EMA Simulator Engine Primed</h4>
                            <p className="text-[11px] text-white/45 max-w-md mt-1 leading-relaxed font-sans">
                              Press the <b>"TEST (RUN SIMULATION)"</b> button above to calculate backtested trading returns for all selected EMA combos using standard crossover rules.
                            </p>
                          </div>
                        </div>
                      )}
                    </motion.div>
                  )}

                  {activeTab === "institutionalTrendScreener" && (
                    <motion.div
                      key="institutional-trend-screener-view"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 10 }}
                      className="space-y-6 w-full text-left"
                    >
                      {/* Explanatory Header */}
                      <div className="bg-white/[0.02] rounded-2xl p-5 border border-white/5 space-y-4">
                        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                          <div>
                            <h3 className="text-sm font-bold text-white flex items-center gap-2">
                              <Activity className="h-4.5 w-4.5 text-amber-500 animate-pulse" />
                              <span className="font-sans font-extrabold text-[#ffffff] uppercase tracking-wide">Institutional Trend Alignment Screener</span>
                            </h3>
                            <p className="text-[11px] text-white/40 mt-1 leading-relaxed">
                              Screens Nifty 500 and other cap segments to find stocks trading in alignment with the long-term institutional trend (using the 200-day Exponential Moving Average).
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Control Panel Card */}
                      <div className="bg-white/[0.02] border border-white/5 rounded-2xl p-5">
                        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-end">
                          {/* Segment Selector */}
                          <div className="space-y-2">
                            <label className="block text-[10px] uppercase font-bold text-white/45 tracking-wider">Market Capitalization</label>
                            <select
                              value={itScanMarketCap}
                              onChange={(e) => setItScanMarketCap(e.target.value as any)}
                              className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-mono focus:border-amber-500/50 focus:outline-none cursor-pointer"
                            >
                              <option value="all">Nifty 500 (All Caps)</option>
                              <option value="large">Large Cap (Nifty 100)</option>
                              <option value="mid">Mid Cap (Nifty Midcap 150)</option>
                              <option value="small">Small Cap (Nifty Smallcap 250)</option>
                            </select>
                          </div>

                          {/* Pool Size Selector */}
                          <div className="space-y-2">
                            <label className="block text-[10px] uppercase font-bold text-white/45 tracking-wider">Scan Pool Limit</label>
                            <select
                              value={itScanLimit}
                              onChange={(e) => setItScanLimit(Number(e.target.value))}
                              className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-mono focus:border-amber-500/50 focus:outline-none cursor-pointer"
                            >
                              <option value="50">Top 50 stocks</option>
                              <option value="100">Top 100 stocks</option>
                              <option value="200">Top 200 stocks</option>
                              <option value="500">All 500 stocks</option>
                            </select>
                          </div>

                          {/* Trend Filter */}
                          <div className="space-y-2">
                            <label className="block text-[10px] uppercase font-bold text-white/45 tracking-wider">Trend Alignment</label>
                            <select
                              value={itTrendFilter}
                              onChange={(e) => setItTrendFilter(e.target.value as any)}
                              className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-xs text-white font-mono focus:border-amber-500/50 focus:outline-none cursor-pointer"
                            >
                              <option value="all">All Trends</option>
                              <option value="bullish">Bullish Alignment (Close &gt; EMA 200)</option>
                              <option value="bearish">Bearish Alignment (Close &lt; EMA 200)</option>
                            </select>
                          </div>

                          {/* Action Button */}
                          <div className="flex gap-2">
                            <button
                              onClick={runInstitutionalTrendScan}
                              disabled={isITScanning}
                              className="flex-1 bg-amber-500 hover:bg-amber-600 disabled:bg-amber-500/40 text-black font-extrabold text-xs uppercase py-2.5 px-4 rounded-xl transition-all cursor-pointer flex items-center justify-center gap-2 active:scale-95 disabled:scale-100"
                            >
                              {isITScanning ? (
                                <>
                                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                                  Scanning...
                                </>
                              ) : (
                                <>
                                  <Search className="h-3.5 w-3.5" />
                                  Scan Stocks
                                </>
                              )}
                            </button>

                            {itResults.length > 0 && (
                              <button
                                onClick={downloadInstitutionalTrendCSV}
                                className="bg-white/5 hover:bg-white/10 text-white font-bold border border-white/10 p-2.5 rounded-xl transition-all cursor-pointer flex items-center justify-center"
                                title="Export CSV Report"
                              >
                                <Download className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Error Banner */}
                      {itError && (
                        <div className="bg-rose-500/10 border border-rose-500/25 rounded-2xl p-4 text-xs font-mono text-rose-400 flex items-center gap-2">
                          <AlertCircle className="h-4.5 w-4.5 text-rose-455 animate-bounce shrink-0" />
                          <span><b>Scan Error:</b> {itError}</span>
                        </div>
                      )}

                      {/* Results Table */}
                      {itResults.length > 0 ? (
                        <div className="bg-white/[0.02] border border-white/5 rounded-2xl overflow-hidden">
                          <div className="px-5 py-4 bg-white/[0.01] border-b border-white/5 flex justify-between items-center">
                            <div>
                              <h4 className="text-xs font-bold text-white uppercase tracking-wider font-mono">Screened Stock Candidates</h4>
                              <p className="text-[10px] text-white/30 mt-0.5 font-sans">Stocks matching the long term 200 EMA criteria, ordered by distance from the trend line.</p>
                            </div>
                            <span className="text-[10px] font-mono text-amber-500 bg-amber-500/10 py-1 px-2.5 rounded-lg font-bold border border-amber-500/15">
                              {itResults.length} matches found
                            </span>
                          </div>

                          <div className="overflow-x-auto max-h-[500px] overflow-y-auto">
                            <table className="w-full text-xs text-left text-slate-355 font-mono">
                              <thead className="text-[10px] text-white/40 uppercase bg-white/[0.02] border-b border-white/5 tracking-wider sticky top-0 bg-[#070709] z-10 font-bold">
                                <tr>
                                  <th scope="col" className="px-5 py-3">Rank</th>
                                  <th scope="col" className="px-5 py-3">Symbol</th>
                                  <th scope="col" className="px-5 py-3">Company Name</th>
                                  <th scope="col" className="px-5 py-3 text-right">Close Price</th>
                                  <th scope="col" className="px-5 py-3 text-right">200 EMA</th>
                                  <th scope="col" className="px-5 py-3 text-right">Distance (%)</th>
                                  <th scope="col" className="px-5 py-3 text-center">Trend Status</th>
                                  <th scope="col" className="px-5 py-3 text-right">Volume Ratio (vs 20d MA)</th>
                                  <th scope="col" className="px-5 py-3 text-center">Action</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-white/[0.03]">
                                {itResults.map((item, idx) => {
                                  const isBullish = item.trend === "BULLISH";
                                  return (
                                    <tr key={item.symbol} className="hover:bg-white/[0.02] transition-colors">
                                      {/* Rank */}
                                      <td className="px-5 py-3 text-white/50">{idx + 1}</td>
                                      
                                      {/* Symbol */}
                                      <td className="px-5 py-3 font-extrabold text-white">{item.symbol}</td>
                                      
                                      {/* Company Name */}
                                      <td className="px-5 py-3 text-white/60 max-w-[200px] truncate font-sans font-medium">{item.name}</td>
                                      
                                      {/* Close Price */}
                                      <td className="px-5 py-3 text-right font-extrabold text-white">
                                        ₹{item.close.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                                      </td>
                                      
                                      {/* 200 EMA */}
                                      <td className="px-5 py-3 text-right text-white/50">
                                        ₹{item.ema200.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                                      </td>
                                      
                                      {/* Distance */}
                                      <td className={`px-5 py-3 text-right font-extrabold ${isBullish ? "text-emerald-400" : "text-rose-455"}`}>
                                        {isBullish ? "+" : ""}{item.distancePercent}%
                                      </td>
                                      
                                      {/* Trend Status */}
                                      <td className="px-5 py-3 text-center">
                                        <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                                          isBullish 
                                            ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20" 
                                            : "bg-rose-500/10 text-rose-455 border border-rose-500/20"
                                        }`}>
                                          {item.trend}
                                        </span>
                                      </td>
                                      
                                      {/* Volume Spike */}
                                      <td className="px-5 py-3 text-right font-bold text-white/70">
                                        {item.volumeSpikeRatio}x
                                      </td>
                                      
                                      {/* Action */}
                                      <td className="px-5 py-3 text-center">
                                        <button
                                          onClick={() => {
                                            setSelectedRange("1y");
                                            setSelectedInterval("1d");
                                            setSelectedSymbol(item.symbol);
                                            setTickerInput(item.symbol);
                                            setActiveTab("chart");
                                          }}
                                          className="px-2.5 py-1 text-[9px] uppercase font-extrabold text-amber-500 hover:text-black hover:bg-amber-500 bg-amber-500/10 border border-amber-500/20 rounded-md transition-all cursor-pointer"
                                          title="Switch to Interactive Charts"
                                        >
                                          Analyze Price
                                        </button>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      ) : (
                        <div className="bg-white/[0.01] rounded-2xl p-8 text-center border border-white/5 flex flex-col items-center justify-center space-y-4 py-16">
                          <div className="p-4 bg-white/5 text-amber-500 rounded-full border border-white/5">
                            <Activity className="h-6 w-6" />
                          </div>
                          <div>
                            <h4 className="text-sm font-bold text-white/80 font-sans">No Scan Data</h4>
                            <p className="text-[11px] text-white/45 max-w-sm mt-1 leading-relaxed font-sans mt-1">
                              Select a market capitalization segment and alignment configuration, then press <b>Scan Stocks</b> to start screening.
                            </p>
                          </div>
                        </div>
                      )}
                    </motion.div>
                  )}

                  {activeTab === "niftyPredictiveEngine" && (
                    <motion.div
                      key="nifty-predictive-engine-view"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 10 }}
                      className="space-y-6 w-full text-left"
                    >
                      {/* Explanatory Header */}
                      <div className="bg-white/[0.02] rounded-2xl p-5 border border-white/5 space-y-4">
                        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                          <div>
                            <h3 className="text-sm font-bold text-white flex items-center gap-2">
                              <TrendingUp className="h-4.5 w-4.5 text-amber-500 animate-pulse" />
                              <span className="font-sans font-extrabold text-[#ffffff] uppercase tracking-wide">Nifty 50 Directional & Range Predictive Engine</span>
                            </h3>
                            <p className="text-[11px] text-white/40 mt-1 leading-relaxed">
                              Uses a 10-year optimized predictive algorithm aligning Nifty's daily candles, short-term trends, overbought/oversold levels, and overnight US S&P 500 closes to project next-day direction, market regime, support/resistance range, and contrarian trades.
                            </p>
                          </div>
                          <button
                            onClick={() => fetchNiftyPrediction(useCustomPcr && userPcrInput ? Number(userPcrInput) : undefined)}
                            disabled={isNiftyPredicting}
                            className="bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-black py-2 px-5 rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 shadow-lg shadow-amber-600/10 transition-all cursor-pointer"
                          >
                            {isNiftyPredicting ? "Analyzing Nifty..." : "🔄 Refresh Prediction"}
                          </button>
                        </div>
                      </div>

                      {niftyPredictError && (
                        <div className="bg-rose-500/10 border border-rose-500/20 text-rose-400 rounded-xl p-4 text-xs font-mono">
                          Error: {niftyPredictError}
                        </div>
                      )}

                      {/* Main Prediction Grid */}
                      {niftyPrediction ? (
                        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                          {/* Col 1: Direction Gauge & Regime */}
                          <div className="bg-white/[0.02] border border-white/5 rounded-2xl p-6 flex flex-col justify-between space-y-6">
                            <div>
                              <span className="text-[10px] uppercase font-bold text-white/35 tracking-wider">Next-Day Directional Prediction</span>
                              
                              {/* Prediction Status Badge */}
                              <div className="mt-4 flex flex-col items-center justify-center p-6 bg-black/40 rounded-2xl border border-white/5">
                                <span className={`text-4xl font-black tracking-wider ${
                                  niftyPrediction.direction === "UP" ? "text-emerald-400" :
                                  niftyPrediction.direction === "DOWN" ? "text-rose-455" : "text-amber-500"
                                }`}>
                                  {niftyPrediction.direction}
                                </span>
                                <span className="text-[10px] text-white/40 uppercase font-mono tracking-widest mt-2">
                                  Confidence: {niftyPrediction.confidence}%
                                </span>
                                
                                {/* Subtitle indicator */}
                                <div className="mt-4 text-center">
                                  <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${
                                    niftyPrediction.direction === "UP" ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20" :
                                    niftyPrediction.direction === "DOWN" ? "bg-rose-500/10 text-rose-400 border border-rose-500/20" :
                                    "bg-amber-500/10 text-amber-500 border border-amber-500/20"
                                  }`}>
                                    {niftyPrediction.direction === "UP" && "📈 BUY / LONG SIDE"}
                                    {niftyPrediction.direction === "DOWN" && "📉 SELL / SHORT SIDE"}
                                    {niftyPrediction.direction === "SIDEWAYS" && "⚖️ RANGE BOUND / NO SIGNAL"}
                                  </span>
                                </div>
                              </div>
                            </div>

                            <div className="space-y-4">
                              <div>
                                <span className="text-[10px] uppercase font-bold text-white/35 tracking-wider">Engine Context & Trigger Reason</span>
                                <p className="text-xs text-white/70 mt-1 leading-relaxed bg-black/20 p-3.5 rounded-xl border border-white/5 font-sans">
                                  {niftyPrediction.reason}
                                </p>
                              </div>

                              <div className="flex justify-between items-center p-3 bg-white/[0.01] border border-white/5 rounded-xl">
                                <span className="text-xs text-white/50 font-sans">Market Regime State</span>
                                <span className={`text-xs font-extrabold px-2.5 py-0.5 rounded font-mono ${
                                  niftyPrediction.regime === "TRENDING" 
                                    ? "bg-amber-500/10 text-amber-400 border border-amber-500/20" 
                                    : "bg-blue-500/10 text-blue-400 border border-blue-500/20"
                                }`}>
                                  {niftyPrediction.regime}
                                </span>
                              </div>
                            </div>
                          </div>

                          {/* Col 2: Support & Resistance Ranges */}
                          <div className="bg-white/[0.02] border border-white/5 rounded-2xl p-6 flex flex-col justify-between space-y-6">
                            <div>
                              <div className="flex justify-between items-center">
                                <span className="text-[10px] uppercase font-bold text-white/35 tracking-wider">Expected Daily Range Boundaries</span>
                                <span className="bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 text-[9px] font-bold px-2 py-0.5 rounded">
                                  86.35% Backtest Success
                                </span>
                              </div>

                              <div className="mt-5 space-y-5 bg-black/30 p-5 rounded-2xl border border-white/5">
                                {/* Resistance */}
                                <div className="flex justify-between items-center">
                                  <div className="flex flex-col">
                                    <span className="text-[10px] text-rose-455 font-bold uppercase tracking-wider">Upper Resistance (R1)</span>
                                    <span className="text-[9px] text-white/30">Target Volatility Boundary</span>
                                  </div>
                                  <span className="text-lg font-black text-rose-400 font-mono">
                                    ₹{niftyPrediction.resistance.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                                  </span>
                                </div>

                                {/* Current Close Price */}
                                <div className="border-t border-b border-white/5 py-4 flex justify-between items-center">
                                  <div className="flex flex-col">
                                    <span className="text-[10px] text-white/40 uppercase font-mono">Last Closing Price</span>
                                    <span className="text-[9px] text-white/30">Nifty Index Close ({niftyPrediction.date})</span>
                                  </div>
                                  <span className="text-base font-extrabold text-white/90 font-mono">
                                    ₹{niftyPrediction.price.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                                  </span>
                                </div>

                                {/* Support */}
                                <div className="flex justify-between items-center">
                                  <div className="flex flex-col">
                                    <span className="text-[10px] text-emerald-400 font-bold uppercase tracking-wider">Lower Support (S1)</span>
                                    <span className="text-[9px] text-white/30 font-sans">Target Volatility Boundary</span>
                                  </div>
                                  <span className="text-lg font-black text-emerald-400 font-mono">
                                    ₹{niftyPrediction.support.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                                  </span>
                                </div>
                              </div>
                            </div>

                            {/* Options Data / PCR Interactive Panel */}
                            <div className="bg-black/40 rounded-xl p-4.5 border border-white/5 space-y-4">
                              <div className="flex justify-between items-center">
                                <span className="text-[10px] uppercase font-bold text-white/35 tracking-wider">Options Sentiment Indicator</span>
                                <span className="text-[9px] text-amber-500 font-mono uppercase bg-amber-500/10 px-1.5 py-0.5 rounded">
                                  {niftyPrediction.indicators.isPcrProvided ? "LIVE OVERRIDE" : "DERIVED"}
                                </span>
                              </div>

                              <div className="flex justify-between items-center">
                                <span className="text-xs text-white/50">Put-Call Ratio (PCR)</span>
                                <span className={`text-sm font-black font-mono ${
                                  niftyPrediction.indicators.derivedPcr > 1.2 ? "text-emerald-400" :
                                  niftyPrediction.indicators.derivedPcr < 0.8 ? "text-rose-455" : "text-white"
                                }`}>
                                  {niftyPrediction.indicators.derivedPcr.toFixed(2)}
                                </span>
                              </div>

                              <div className="space-y-3 pt-2 border-t border-white/5">
                                <div className="flex items-center gap-2">
                                  <input
                                    type="checkbox"
                                    id="custom-pcr-checkbox"
                                    checked={useCustomPcr}
                                    onChange={(e) => setUseCustomPcr(e.target.checked)}
                                    className="rounded bg-black border-white/10 text-amber-600 focus:ring-amber-500/50 cursor-pointer h-3.5 w-3.5"
                                  />
                                  <label htmlFor="custom-pcr-checkbox" className="text-[10px] text-white/60 select-none cursor-pointer font-bold uppercase tracking-wider">
                                    Enable Live PCR Override
                                  </label>
                                </div>

                                {useCustomPcr && (
                                  <div className="flex gap-2 items-center">
                                    <input
                                      type="number"
                                      step="0.05"
                                      min="0.4"
                                      max="2.0"
                                      placeholder="Live PCR (e.g. 1.05)"
                                      value={userPcrInput}
                                      onChange={(e) => setUserPcrInput(e.target.value)}
                                      className="bg-black/50 border border-white/10 rounded-lg px-2.5 py-1 text-xs text-white font-mono focus:border-amber-500/50 focus:outline-none w-full"
                                    />
                                    <button
                                      onClick={() => fetchNiftyPrediction(Number(userPcrInput))}
                                      className="bg-amber-600/20 hover:bg-amber-500 hover:text-black text-amber-400 border border-amber-500/30 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap"
                                    >
                                      Apply Live PCR
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Col 3: Special Events & Verification Stats */}
                          <div className="space-y-6">
                            {/* Special Event Alerts */}
                            <div className="bg-white/[0.02] border border-white/5 rounded-2xl p-6 space-y-4">
                              <span className="text-[10px] uppercase font-bold text-white/35 tracking-wider block">Special Setup Scans</span>

                              <div className="space-y-3.5">
                                {/* Short Covering Alert */}
                                <div className={`p-4 rounded-xl border flex justify-between items-start gap-4 transition-all ${
                                  niftyPrediction.shortCovering 
                                    ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400" 
                                    : "bg-white/[0.01] border-white/5 text-white/35"
                                }`}>
                                  <div>
                                    <h4 className="text-xs font-extrabold uppercase tracking-wide flex items-center gap-1.5">
                                      🚀 Short Covering Rebound
                                      {niftyPrediction.shortCovering && (
                                        <span className="bg-emerald-500 text-black text-[8px] font-black px-1.5 py-0.2 rounded-full animate-bounce">
                                          ACTIVE
                                        </span>
                                      )}
                                    </h4>
                                    <p className="text-[10px] text-white/50 mt-1 leading-relaxed">
                                      {niftyPrediction.shortCovering 
                                        ? "Oversold structure with high volume bullish breakout candle detected! High probability continuation next session (75% win rate)."
                                        : "Short covering trigger criteria not met (RSI oversold + volume spike + bullish pinbar)."}
                                    </p>
                                  </div>
                                </div>

                                {/* Contrarian Mean Reversion Setup */}
                                <div className={`p-4 rounded-xl border flex justify-between items-start gap-4 transition-all ${
                                  niftyPrediction.contrarian.triggered 
                                    ? "bg-amber-500/10 border-amber-500/20 text-amber-400" 
                                    : "bg-white/[0.01] border-white/5 text-white/35"
                                }`}>
                                  <div>
                                    <h4 className="text-xs font-extrabold uppercase tracking-wide flex items-center gap-1.5">
                                      🔄 Contrarian Mean Reversion
                                      {niftyPrediction.contrarian.triggered && (
                                        <span className="bg-amber-500 text-black text-[8px] font-black px-1.5 py-0.2 rounded-full animate-pulse">
                                          {niftyPrediction.contrarian.type}
                                        </span>
                                      )}
                                    </h4>
                                    <p className="text-[10px] text-white/50 mt-1 leading-relaxed">
                                      {niftyPrediction.contrarian.triggered
                                        ? niftyPrediction.contrarian.reason
                                        : "Bollinger Band boundary exhaustion setup not detected. No contrarian trade triggered."}
                                    </p>
                                  </div>
                                </div>
                              </div>
                            </div>

                            {/* Backtest validation stats card */}
                            <div className="bg-white/[0.02] border border-white/5 rounded-2xl p-6">
                              <span className="text-[10px] uppercase font-bold text-white/35 tracking-wider block mb-3">10-Year Backtest Verification</span>
                              <div className="overflow-hidden border border-white/5 rounded-xl">
                                <table className="w-full text-left border-collapse text-xs font-mono">
                                  <thead>
                                    <tr className="bg-white/5 text-white/40">
                                      <th className="px-3.5 py-2 font-bold uppercase tracking-wider">Metrics Setup</th>
                                      <th className="px-3.5 py-2 font-bold uppercase tracking-wider text-right">Backtest Win %</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-white/5 text-white/70">
                                    <tr>
                                      <td className="px-3.5 py-2">Direction (Ultra-High)</td>
                                      <td className="px-3.5 py-2 text-right font-extrabold text-emerald-400">70.42%</td>
                                    </tr>
                                    <tr>
                                      <td className="px-3.5 py-2">Direction (Balanced)</td>
                                      <td className="px-3.5 py-2 text-right font-bold text-white/80">69.88%</td>
                                    </tr>
                                    <tr>
                                      <td className="px-3.5 py-2">Range Boundary (S&R)</td>
                                      <td className="px-3.5 py-2 text-right font-bold text-white/80">86.35%</td>
                                    </tr>
                                    <tr>
                                      <td className="px-3.5 py-2">Short Covering Momentum</td>
                                      <td className="px-3.5 py-2 text-right font-extrabold text-emerald-400">75.00%</td>
                                    </tr>
                                    <tr>
                                      <td className="px-3.5 py-2">Contrarian Mean Reversion</td>
                                      <td className="px-3.5 py-2 text-right font-bold text-white/80">55.00%</td>
                                    </tr>
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="bg-white/[0.01] rounded-2xl p-8 text-center border border-white/5 flex flex-col items-center justify-center space-y-4 py-20">
                          {isNiftyPredicting ? (
                            <div className="flex flex-col items-center gap-3">
                              <div className="h-8 w-8 border-4 border-amber-500/35 border-t-amber-500 rounded-full animate-spin"></div>
                              <span className="text-xs text-white/50 font-mono">Running predictive rules over historical and live daily candles...</span>
                            </div>
                          ) : (
                            <>
                              <div className="p-4 bg-white/5 text-amber-500 rounded-full border border-white/5">
                                <TrendingUp className="h-6 w-6" />
                              </div>
                              <div>
                                <h4 className="text-sm font-bold text-white/80 font-sans">No Prediction Generated</h4>
                                <p className="text-[11px] text-white/45 max-w-sm mt-1 leading-relaxed font-sans">
                                  Press the button below to fetch current daily charts for Nifty, S&P 500, and India VIX to calculate next-day setups.
                                </p>
                              </div>
                              <button
                                onClick={() => fetchNiftyPrediction(useCustomPcr && userPcrInput ? Number(userPcrInput) : undefined)}
                                className="bg-amber-600 hover:bg-amber-500 text-black py-2 px-5 rounded-xl text-xs font-extrabold transition-all cursor-pointer shadow-lg shadow-amber-600/10"
                              >
                                Generate Nifty Predictions
                              </button>
                            </>
                          )}
                        </div>
                      )}

                      {/* Technical Indicators Sub-panel */}
                      {niftyPrediction && (
                        <div className="bg-white/[0.02] border border-white/5 rounded-2xl p-6">
                          <span className="text-[10px] uppercase font-bold text-white/35 tracking-wider block mb-4">Aligned Technical Parameters Matrix</span>
                          <div className="grid grid-cols-2 md:grid-cols-6 gap-4">
                            
                            {/* RSI */}
                            <div className="bg-black/30 border border-white/5 rounded-xl p-3 flex flex-col items-center">
                              <span className="text-[9px] uppercase font-bold text-white/40 font-sans">Nifty RSI (14)</span>
                              <span className="text-sm font-mono font-black text-white mt-1.5">
                                {niftyPrediction.indicators.rsi.toFixed(2)}
                              </span>
                            </div>

                            {/* VIX */}
                            <div className="bg-black/30 border border-white/5 rounded-xl p-3 flex flex-col items-center">
                              <span className="text-[9px] uppercase font-bold text-white/40 font-sans">India VIX</span>
                              <span className="text-sm font-mono font-black text-white mt-1.5">
                                {niftyPrediction.indicators.vix.toFixed(2)}
                              </span>
                            </div>

                            {/* US return */}
                            <div className="bg-black/30 border border-white/5 rounded-xl p-3 flex flex-col items-center">
                              <span className="text-[9px] uppercase font-bold text-white/40 font-sans">US S&P 500 Ret</span>
                              <span className={`text-sm font-mono font-black mt-1.5 ${
                                niftyPrediction.indicators.usChgPct > 0 ? "text-emerald-400" :
                                niftyPrediction.indicators.usChgPct < 0 ? "text-rose-455" : "text-white"
                              }`}>
                                {niftyPrediction.indicators.usChgPct > 0 ? "+" : ""}{niftyPrediction.indicators.usChgPct.toFixed(2)}%
                              </span>
                              <span className="text-[8px] text-white/20 mt-1 font-mono">{niftyPrediction.indicators.usPrevDate}</span>
                            </div>

                            {/* EMA 9 */}
                            <div className="bg-black/30 border border-white/5 rounded-xl p-3 flex flex-col items-center">
                              <span className="text-[9px] uppercase font-bold text-white/40 font-sans">EMA 9 Close</span>
                              <span className="text-sm font-mono font-black text-white mt-1.5">
                                ₹{Math.round(niftyPrediction.indicators.ema9).toLocaleString("en-IN")}
                              </span>
                            </div>

                            {/* EMA 21 */}
                            <div className="bg-black/30 border border-white/5 rounded-xl p-3 flex flex-col items-center">
                              <span className="text-[9px] uppercase font-bold text-white/40 font-sans">EMA 21 Close</span>
                              <span className="text-sm font-mono font-black text-white mt-1.5">
                                ₹{Math.round(niftyPrediction.indicators.ema21).toLocaleString("en-IN")}
                              </span>
                            </div>

                            {/* Bollinger width */}
                            <div className="bg-black/30 border border-white/5 rounded-xl p-3 flex flex-col items-center">
                              <span className="text-[9px] uppercase font-bold text-white/40 font-sans">BB Width Ratio</span>
                              <span className="text-sm font-mono font-black text-white mt-1.5">
                                {(((niftyPrediction.indicators.bbUpper - niftyPrediction.indicators.bbLower) / niftyPrediction.indicators.bbMiddle) * 100).toFixed(2)}%
                              </span>
                            </div>

                          </div>
                        </div>
                      )}
                    </motion.div>
                  )}

                  {activeTab === "roundingBottomScreener" && (
                    <motion.div
                      key="rounding-bottom-screener-view"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 10 }}
                      className="space-y-6 w-full text-left"
                    >
                      {/* Scanner Header Card */}
                      <div className="bg-[#17171f] rounded-2xl p-6 border border-white/5 space-y-4 shadow-[0_4px_30px_rgba(0,0,0,0.4)]">
                        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                          <div className="space-y-1">
                            <h3 className="text-base font-extrabold text-white flex items-center gap-2">
                              <Target className="h-5 w-5 text-amber-500 animate-pulse" />
                              <span className="font-sans font-extrabold uppercase tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-amber-400 to-amber-600">Nifty 500 Rounding Bottom (Cup) Pattern Screener</span>
                            </h3>
                            <p className="text-[11px] text-white/50 leading-relaxed max-w-3xl">
                              Screens active Nifty indices to identify classical Rounding Bottom (Cup-and-Handle basis) formations over a stable 180-trading-day (~9 calendar months) lookback window. The algorithm executes least-squares quadratic regression fitting (Concave Parabolic curve check) and matches volume dryness trends and Relative Strength, coupled with dynamic multi-metric fundamental observation scoring.
                            </p>
                          </div>
                        </div>

                        {/* Scanner Configuration Controls */}
                        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 pt-3 border-t border-white/5">
                          <div className="space-y-1.5 text-left">
                            <span className="block text-[10px] text-white/40 uppercase font-bold tracking-wider font-sans">Market Cap Segment</span>
                            <div className="relative">
                              <select
                                value={rbMarketCap}
                                onChange={(e) => setRbMarketCap(e.target.value as "large" | "mid" | "small")}
                                className="w-full bg-black/40 border border-white/10 rounded-xl px-2.5 py-2 text-xs font-semibold text-white focus:outline-none focus:ring-1 focus:ring-amber-500"
                              >
                                <option value="large" className="bg-[#15151a]">Large Cap Segment</option>
                                <option value="mid" className="bg-[#15151a]">Mid Cap Segment</option>
                                <option value="small" className="bg-[#15151a]">Small Cap Segment</option>
                              </select>
                            </div>
                          </div>

                          <div className="space-y-1.5 text-left">
                            <span className="block text-[10px] text-white/40 uppercase font-bold tracking-wider font-sans">Scanner Pool Size</span>
                            <div className="relative">
                              <select
                                value={rbLimit}
                                onChange={(e) => setRbLimit(Number(e.target.value))}
                                className="w-full bg-black/40 border border-white/10 rounded-xl px-2.5 py-2 text-xs font-semibold text-white focus:outline-none focus:ring-1 focus:ring-amber-500"
                              >
                                <option value={50} className="bg-[#15151a]">Top 50 stocks</option>
                                <option value={100} className="bg-[#15151a]">Top 100 stocks</option>
                                <option value={150} className="bg-[#15151a]">Top 150 stocks</option>
                              </select>
                            </div>
                          </div>

                          <div className="space-y-1.5 text-left">
                            <span className="block text-[10px] text-white/40 uppercase font-bold tracking-wider font-sans">Nifty Trend Filter</span>
                            <div className="flex items-center pt-2">
                              <input
                                type="checkbox"
                                id="nifty-trend-filter-toggle"
                                checked={rbNiftyFilter}
                                onChange={(e) => setRbNiftyFilter(e.target.checked)}
                                className="h-4 w-4 bg-black/40 border-white/10 text-amber-500 focus:ring-amber-500/20 rounded cursor-pointer"
                              />
                              <label htmlFor="nifty-trend-filter-toggle" className="ml-2 text-xs font-semibold text-white/80 cursor-pointer select-none">
                                Active Regime (EMA 50) filter
                              </label>
                            </div>
                          </div>

                          <div className="flex items-end justify-end gap-3 pt-3 md:pt-0">
                            {rbResults.length > 0 && (
                              <button
                                onClick={downloadRoundingBottomCSV}
                                className="bg-white/5 hover:bg-white/10 border border-white/10 text-white py-2 px-4.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer active:scale-95"
                              >
                                <Download className="h-4 w-4" />
                                <span>Export CSV</span>
                              </button>
                            )}

                            <button
                              onClick={runRoundingBottomScan}
                              disabled={isRBScanning}
                              className={`bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black py-2.5 px-6 rounded-xl text-xs font-black flex items-center justify-center gap-2 shadow-lg shadow-amber-500/15 transition-all cursor-pointer active:scale-95 ${
                                isRBScanning ? "opacity-50 cursor-not-allowed" : ""
                              }`}
                            >
                              {isRBScanning ? (
                                <>
                                  <span className="animate-spin inline-block h-3.5 w-3.5 border-2 border-black border-t-transparent rounded-full" />
                                  <span>Screening Market...</span>
                                </>
                              ) : (
                                <>
                                  <Search className="h-4 w-4" />
                                  <span>Run Rounding Bottom Screen</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Error State */}
                      {rbError && (
                        <div className="bg-rose-500/10 border border-rose-500/20 rounded-xl p-4 text-xs text-rose-450 text-left font-sans flex items-center gap-2.5">
                          <span className="h-2 w-2 rounded-full bg-rose-500 animate-ping"></span>
                          <span><b>System Alert:</b> {rbError}</span>
                        </div>
                      )}

                      {/* Summary Cards Panel */}
                      {rbResults.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                          {/* Nifty State */}
                          <div className="bg-[#101014] rounded-2xl p-4 border border-white/5 flex flex-col justify-between">
                            <span className="text-[8px] text-white/30 uppercase font-bold tracking-widest font-mono">NIFTY 50 Market Regime</span>
                            <div className="flex items-baseline gap-2 mt-2">
                              <span className={`text-xl font-black ${rbNiftyBullish ? "text-emerald-400 animate-pulse" : "text-rose-400 animate-pulse"}`}>
                                {rbNiftyBullish ? "BULLISH REGIME" : "BEARISH DRAG"}
                              </span>
                              <span className="text-[10px] font-mono text-white/40">
                                (3M: {rbNiftyReturn3M >= 0 ? "+" : ""}{rbNiftyReturn3M.toFixed(2)}%)
                              </span>
                            </div>
                            <span className="text-[10px] text-slate-400 mt-2 font-sans line-clamp-1">
                              {rbNiftyBullish ? "Macro indicators showing upward momentum safety support." : "Caution advised: Index is consolidating below EMA 50."}
                            </span>
                          </div>

                          {/* Candidates Count */}
                          <div className="bg-[#101014] rounded-2xl p-4 border border-[#f59e0b]/20 flex flex-col justify-between">
                            <span className="text-[8px] text-[#f59e0b]/60 uppercase font-bold tracking-widest font-mono">Screened Candidates</span>
                            <div className="flex items-baseline gap-2 mt-2">
                              <span className="text-2xl font-black text-white font-mono">{rbResults.length}</span>
                              <span className="text-[10px] text-[#f59e0b] font-sans font-extrabold">(TOP 10 LISTED)</span>
                            </div>
                            <span className="text-[10px] text-slate-400 mt-2 font-sans line-clamp-1">
                              Fitted out of {rbLimit} total active Nifty constituents.
                            </span>
                          </div>

                          {/* Average Fitting Accuracy */}
                          <div className="bg-[#101014] rounded-2xl p-4 border border-white/5 flex flex-col justify-between">
                            <span className="text-[8px] text-white/30 uppercase font-bold tracking-widest font-mono">Average Fitting Accuracy</span>
                            <div className="flex items-baseline gap-2 mt-2">
                              <span className="text-2xl font-black text-teal-400 font-mono">
                                {(rbResults.reduce((sum, r) => sum + r.fittingAccuracy, 0) / rbResults.length).toFixed(1)}%
                              </span>
                              <span className="text-[10px] text-teal-500 font-sans font-bold">R² Match</span>
                            </div>
                            <span className="text-[10px] text-slate-400 mt-2 font-sans line-clamp-1">
                              Quantifying curvature of price troughs against parabolic arcs.
                            </span>
                          </div>
                        </div>
                      )}

                      {/* Main Dynamic Table */}
                      {rbResults.length > 0 && (
                        <div className="space-y-4">
                          <div className="bg-[#0e0e12] rounded-2xl border border-white/5 overflow-hidden shadow-2xl">
                            <div className="overflow-x-auto">
                              <table className="w-full text-left border-collapse font-sans text-xs">
                                <thead>
                                  <tr className="border-b border-white/10 text-white/40 text-[9px] uppercase tracking-wider font-extrabold bg-white/[0.01]">
                                    <th className="py-3 px-4 text-center">Rank</th>
                                    <th className="py-3 px-2">Symbol & Company</th>
                                    <th className="py-3 px-2 text-right">Close (INR)</th>
                                    <th className="py-3 px-2 text-right">Fitting Match (R²)</th>
                                    <th className="py-3 px-2 text-right">U-Volume Profile</th>
                                    <th className="py-3 px-2 text-right text-amber-500 font-extrabold uppercase">⚡ Breakout Spike</th>
                                    <th className="py-3 px-2 text-right">Relative Strength 3M</th>
                                    <th className="py-3 px-2 text-right">Fundament Score</th>
                                    <th className="py-3 px-4 text-right">Breakout Success Prob</th>
                                    <th className="py-3 px-4 text-center">Actions</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-white/[0.03]">
                                  {rbResults.map((item, index) => {
                                    const hasGoodFundamentals = item.fundamentalScore >= 70;
                                    return (
                                      <tr key={item.symbol} className="hover:bg-white/[0.01] transition-colors">
                                        {/* Rank */}
                                        <td className="py-3.5 px-4 text-center font-bold">
                                          <span className={`inline-flex items-center justify-center h-5.5 w-5.5 rounded-full text-[10px] font-black ${
                                            index === 0 ? "bg-amber-500/20 text-amber-400 border border-amber-500/30 font-black" : 
                                            index === 1 ? "bg-slate-400/20 text-slate-300 border border-slate-400/30" :
                                            index === 2 ? "bg-amber-700/20 text-amber-600 border border-amber-700/30" :
                                            "bg-[#15151a] text-slate-400"
                                          }`}>
                                            {index + 1}
                                          </span>
                                        </td>

                                        {/* Symbol & Name */}
                                        <td className="py-3.5 px-2">
                                          <div className="flex flex-col">
                                            <span className="font-extrabold text-white text-xs">{item.symbol}</span>
                                            <span className="text-[10px] text-white/40 font-medium truncate max-w-[150px]">{item.name}</span>
                                          </div>
                                        </td>

                                        {/* Close */}
                                        <td className="py-3.5 px-2 text-right font-bold text-white font-mono">
                                          ₹{item.close?.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                                        </td>

                                        {/* Fitting Accuracy */}
                                        <td className="py-3.5 px-2 text-right text-teal-400 font-mono font-bold">
                                          {item.fittingAccuracy}%
                                          <span className="text-[8px] text-white/30 block tracking-normal uppercase leading-tight font-sans font-semibold">parabola match</span>
                                        </td>

                                        {/* U-Volume Score */}
                                        <td className="py-3.5 px-2 text-right font-mono text-amber-400 font-semibold">
                                          <div className="flex flex-col items-end">
                                            <span>{item.volumeScore}/100</span>
                                            <span className="text-[8px] text-white/30 block tracking-normal uppercase leading-tight font-sans font-semibold">ratio: {item.volumeRatio}x</span>
                                          </div>
                                        </td>

                                        {/* Breakout Volume Spike */}
                                        <td className="py-3.5 px-2 text-right">
                                          <div className="flex flex-col items-end font-mono">
                                            <span className={(item.breakoutVolumeRatio || 1.0) >= 1.2 ? "text-emerald-400 font-extrabold text-xs" : "text-slate-300"}>
                                              {item.breakoutVolumeRatio !== undefined ? item.breakoutVolumeRatio.toFixed(2) : "1.00"}x
                                            </span>
                                            <span className={`text-[7px] inline-block px-1 py-0.5 rounded uppercase font-sans font-extrabold mt-0.5 leading-none ${
                                              (item.breakoutVolumeRatio || 1.0) >= 1.2 
                                                ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20" 
                                                : "bg-white/5 text-slate-400"
                                            }`}>
                                              {(item.breakoutVolumeRatio || 1.0) >= 1.2 ? "⚡ Sweet Spot" : "Normal"}
                                            </span>
                                          </div>
                                        </td>

                                        {/* Relative Strength vs NIFTY */}
                                        <td className="py-3.5 px-2 text-right font-mono">
                                          <div className="flex flex-col items-end">
                                            <span className={item.rsPercent >= 0 ? "text-emerald-400 font-extrabold" : "text-rose-450"}>
                                              {item.rsPercent >= 0 ? "+" : ""}{item.rsPercent}%
                                            </span>
                                            <span className="text-[8px] text-white/30 block tracking-normal uppercase leading-tight font-sans font-semibold">vs Benchmark Nifty</span>
                                          </div>
                                        </td>

                                        {/* Fundamental Score */}
                                        <td className="py-3.5 px-2 text-right">
                                          <div className="flex flex-col items-end font-mono">
                                            <span className={hasGoodFundamentals ? "text-emerald-400 font-bold" : item.fundamentalScore <= 45 ? "text-amber-500" : "text-white/80"}>
                                              {item.fundamentalScore}/100
                                            </span>
                                            <span className={`text-[7px] inline-block px-1.2 py-0.2 rounded uppercase font-sans font-extrabold mt-0.5 leading-none ${
                                              hasGoodFundamentals ? "bg-emerald-500/10 text-emerald-400" : "bg-white/5 text-slate-400"
                                            }`}>
                                              {hasGoodFundamentals ? "Strong Health" : "Moderate Health"}
                                            </span>
                                          </div>
                                        </td>

                                        {/* Combined Probability of Success */}
                                        <td className="py-3.5 px-4 text-right">
                                          <div className="flex flex-col items-end font-sans">
                                            <span className={`text-sm font-black font-mono ${
                                              item.combinedProbability >= 75 ? "text-emerald-400 drop-shadow-[0_0_8px_rgba(52,211,153,0.15)]" :
                                              item.combinedProbability >= 62 ? "text-green-400" :
                                              item.combinedProbability >= 50 ? "text-amber-500" :
                                              "text-rose-450"
                                            }`}>
                                              {item.combinedProbability}%
                                            </span>
                                            <div className="w-16 bg-white/10 h-1 rounded-full mt-1.5 overflow-hidden">
                                              <div 
                                                className={`h-full rounded-full ${
                                                  item.combinedProbability >= 75 ? "bg-emerald-400" :
                                                  item.combinedProbability >= 62 ? "bg-green-400" :
                                                  item.combinedProbability >= 50 ? "bg-amber-500" :
                                                  "bg-rose-450"
                                                }`} 
                                                style={{ width: `${item.combinedProbability}%` }}
                                              />
                                            </div>
                                          </div>
                                        </td>

                                        {/* Core Chart Switching Action */}
                                        <td className="py-3.5 px-4 text-center">
                                          <div className="flex items-center justify-center gap-1.5">
                                            <button
                                              onClick={() => {
                                                setSelectedRBCandidate(item);
                                                setSelectedRange("1y");
                                                setSelectedInterval("1d");
                                                setSelectedSymbol(item.symbol);
                                                setTickerInput(item.symbol);
                                                setActiveTab("chart");
                                              }}
                                              className="px-2.5 py-1 text-[9px] uppercase font-extrabold text-amber-500 hover:text-black hover:bg-amber-500 bg-amber-500/10 border border-amber-500/20 rounded-md transition-all cursor-pointer"
                                              title="Switch to Interactive Charts"
                                            >
                                              Analyze Price
                                            </button>
                                          </div>
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          </div>

                          {/* Fundamental Observations Subsection */}
                          <div className="bg-[#111116] rounded-2xl p-5 border border-white/5 space-y-4">
                            <h4 className="text-xs font-black text-white uppercase tracking-widest flex items-center gap-1.5 font-sans">
                              <Search className="h-4 w-4 text-amber-500 animate-pulse" />
                              <span>Deep Dive Fundamental Fact Book</span>
                            </h4>
                            <p className="text-[10px] text-slate-400 max-w-4xl leading-relaxed">
                              Fundamental observation is critical to filter out pump-and-dump operations forming deceptive technical curves. Strong cash flow, dynamic Return on Equity (ROE), low corporate leverage metrics, and healthy operating margins indicate robust institutional demand backing the curved breakout.
                            </p>
                            
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                              {rbResults.slice(0, 4).map((cand) => {
                                const f = cand.fundamentals || {};
                                return (
                                  <div key={`fun-card-${cand.symbol}`} className="bg-[#16161f] rounded-xl p-3.5 border border-white/5 space-y-3 font-sans">
                                    <div className="flex justify-between items-center pb-2 border-b border-white/5">
                                      <div className="flex items-center gap-2">
                                        <span className="font-extrabold text-white text-xs">{cand.symbol}</span>
                                        <span className="text-[10px] text-white/40 truncate max-w-[130px]">{cand.name}</span>
                                      </div>
                                      <span className="text-[10px] bg-amber-500/10 text-amber-500 font-bold px-1.5 py-0.5 rounded">
                                        Score: {cand.fundamentalScore}/100
                                      </span>
                                    </div>
                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10px] font-mono leading-relaxed">
                                      <div className="bg-black/20 p-1.5 rounded border border-white/5">
                                        <span className="text-white/30 block text-[8px] uppercase font-bold">Return on Equity</span>
                                        <span className={`font-bold mt-1 inline-block ${f.roe !== null && f.roe > 0.15 ? "text-emerald-400" : "text-white"}`}>
                                          {f.roe !== null ? `${(f.roe * 100).toFixed(1)}%` : "N/A"}
                                        </span>
                                      </div>
                                      <div className="bg-black/20 p-1.5 rounded border border-white/5">
                                        <span className="text-white/30 block text-[8px] uppercase font-bold">Trailing P/E</span>
                                        <span className="font-bold text-white mt-1 inline-block">
                                          {f.pe !== null ? f.pe.toFixed(1) : "N/A"}
                                        </span>
                                      </div>
                                      <div className="bg-black/20 p-1.5 rounded border border-white/5">
                                        <span className="text-white/30 block text-[8px] uppercase font-bold">Debt to Equity</span>
                                        <span className={`font-bold mt-1 inline-block ${f.debtToEquity !== null && f.debtToEquity < 0.6 ? "text-emerald-400" : "text-rose-450"}`}>
                                          {f.debtToEquity !== null ? f.debtToEquity.toFixed(2) : "N/A"}
                                        </span>
                                      </div>
                                      <div className="bg-black/20 p-1.5 rounded border border-white/5">
                                        <span className="text-white/30 block text-[8px] uppercase font-bold">Operating Margin</span>
                                        <span className="font-bold text-white mt-1 inline-block">
                                          {f.operatingMargin !== null ? `${(f.operatingMargin * 100).toFixed(1)}%` : "N/A"}
                                        </span>
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>

                          {/* Technical Concept Callout */}
                          <div className="bg-black/35 border border-white/5 rounded-xl p-4 text-[10px] text-slate-400 leading-relaxed font-sans text-left space-y-1.5">
                            <span className="text-amber-500 font-bold uppercase tracking-wider text-[9px] block">Rounding Bottom Mathematical Fitting Formulation</span>
                            <p>
                              A classical parabolic arc takes the algebraic format f(t) = a(t - t_trough)² + C with a &gt; 0. The screener utilizes a multiple-variable least-squares matrix solver to fit the historical price vectors. Fitting Accuracy correlates directly to the R² coefficient of determination. Meanwhile, the U-profile Volume evaluation validates whether volume drops during the flat consolidation cycle of the cup's bottom, and swells during left-peak descent and right-peak breakout.
                            </p>
                          </div>
                        </div>
                      )}

                      {/* Screener Empty / Initial State */}
                      {rbResults.length === 0 && !isRBScanning && (
                        <div className="bg-white/[0.01] rounded-2xl p-8 text-center border border-white/5 flex flex-col items-center justify-center space-y-4 py-16">
                          <div className="p-4 bg-white/5 text-amber-500 rounded-full border border-white/5">
                            <SlidersHorizontal className="h-6 w-6 animate-pulse" />
                          </div>
                          <div>
                            <h4 className="text-sm font-bold text-white/80 font-sans">Rounding Bottom Pattern Screener Ready</h4>
                            <p className="text-[11px] text-white/45 max-w-sm mt-1 leading-relaxed font-sans">
                              Select your candidate screen capacity limit and trigger the Screen engine to scan active Nifty Equities for Concave Parabolic arcs, volume accumulation curves, and fundamental health vectors.
                            </p>
                          </div>
                        </div>
                      )}
                    </motion.div>
                  )}

                  {activeTab === "emaCrossoverScreener" && (
                    <motion.div
                      key="ema-crossover-screener-view"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 10 }}
                      className="space-y-6 w-full text-left"
                    >
                      {/* EMA Screener Header Card */}
                      <div className="bg-[#17171f] rounded-2xl p-6 border border-white/5 space-y-4 shadow-[0_4px_30px_rgba(0,0,0,0.4)]">
                        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                          <div className="space-y-1">
                            <h3 className="text-base font-extrabold text-white flex items-center gap-2">
                              <Target className="h-5 w-5 text-amber-500 animate-pulse" />
                              <span className="font-sans font-extrabold uppercase tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-amber-400 to-amber-600">EMA Combinatorics Crossover Screener & Backtester</span>
                            </h3>
                            <p className="text-[11px] text-white/50 leading-relaxed max-w-4xl">
                              Screens active capital markets to evaluate all possible 2-EMA & 3-EMA combinations of periods <b>(5, 9, 10, 13, 20, 21, 50, 100, 200)</b> on historical customized date daily price candles. Evaluates 120 combinatoric crossover models per stock to find the strategy with the highest Win Rate (Accuracy), Profit Factor, and trade count stability. Stocks are ranked for the Top 10 list based on active bullish crossover triggers, weighted by accuracy and profit factor.
                            </p>
                          </div>
                        </div>

                        {/* Scanner Configuration Controls */}
                         <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-3 border-t border-white/5">
                           <div className="col-span-1 md:col-span-3 space-y-1.5 text-left">
                             <span className="block text-[10px] text-white/40 uppercase font-bold tracking-wider font-sans">Market Cap Segment</span>
                             <div className="relative">
                               <select
                                 value={emaScanMarketCap}
                                 onChange={(e) => {
                                   setEmaScanMarketCap(e.target.value as "large" | "mid" | "small" | "all");
                                   setEmaScanHasRun(false);
                                   setEmaScanResults([]);
                                 }}
                                 className="w-full bg-black/40 border border-white/10 rounded-xl px-2.5 py-2 text-xs font-semibold text-white focus:outline-none focus:ring-1 focus:ring-amber-500"
                               >
                                 <option value="large" className="bg-[#15151a]">Large Cap Segment</option>
                                 <option value="mid" className="bg-[#15151a]">Mid Cap Segment</option>
                                 <option value="small" className="bg-[#15151a]">Small Cap Segment</option>
                                 <option value="all" className="bg-[#15151a]">All Cap (Nifty 500)</option>
                               </select>
                             </div>
                           </div>

                           <div className="col-span-1 md:col-span-3 space-y-1.5 text-left">
                             <span className="block text-[10px] text-white/40 uppercase font-bold tracking-wider font-sans">Screener Pool Size</span>
                             <div className="relative">
                               <select
                                 value={emaScanLimit}
                                 onChange={(e) => {
                                   setEmaScanLimit(Number(e.target.value));
                                   setEmaScanHasRun(false);
                                   setEmaScanResults([]);
                                 }}
                                 className="w-full bg-black/40 border border-white/10 rounded-xl px-2.5 py-2 text-xs font-semibold text-white focus:outline-none focus:ring-1 focus:ring-amber-500"
                               >
                                 <option value={20} className="bg-[#15151a]">Scan 20 Stocks</option>
                                 <option value={35} className="bg-[#15151a]">Scan 35 Stocks</option>
                                 <option value={50} className="bg-[#15151a]">Scan 50 Stocks</option>
                                 <option value={75} className="bg-[#15151a]">Scan 75 Stocks</option>
                                 <option value={100} className="bg-[#15151a]">Scan 100 Stocks</option>
                                 <option value={200} className="bg-[#15151a]">Scan 200 Stocks</option>
                                 <option value={500} className="bg-[#15151a]">Scan 500 (Full Roster)</option>
                               </select>
                             </div>
                           </div>

                           <div className="col-span-1 md:col-span-3 space-y-1.5 text-left">
                             <span className="block text-[10px] text-white/40 uppercase font-bold tracking-wider font-sans">Start Date</span>
                             <div className="relative">
                               <input
                                 type="date"
                                 value={emaScanStartDate}
                                 onChange={(e) => {
                                   setEmaScanStartDate(e.target.value);
                                   setEmaScanHasRun(false);
                                   setEmaScanResults([]);
                                 }}
                                 className="w-full bg-black/40 border border-white/10 rounded-xl px-2.5 py-2 text-xs font-semibold text-white focus:outline-none focus:ring-1 focus:ring-amber-500 [color-scheme:dark]"
                               />
                             </div>
                           </div>

                           <div className="col-span-1 md:col-span-3 space-y-1.5 text-left">
                             <span className="block text-[10px] text-white/40 uppercase font-bold tracking-wider font-sans">End Date</span>
                             <div className="relative">
                               <input
                                 type="date"
                                 value={emaScanEndDate}
                                 onChange={(e) => {
                                   setEmaScanEndDate(e.target.value);
                                   setEmaScanHasRun(false);
                                   setEmaScanResults([]);
                                 }}
                                 className="w-full bg-[#15151a]/40 border border-white/10 rounded-xl px-2.5 py-2 text-xs font-semibold text-white focus:outline-none focus:ring-1 focus:ring-amber-500 [color-scheme:dark]"
                               />
                             </div>
                           </div>
                        </div>

                        {/* Scanner Action Buttons Row */}
                        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 pt-3 border-t border-white/5">
                          <div className="flex flex-wrap items-center gap-6">
                            <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={showOnlyFreshCrossovers}
                                onChange={(e) => setShowOnlyFreshCrossovers(e.target.checked)}
                                className="w-4 h-4 rounded border-white/10 bg-black/40 text-amber-500 focus:ring-amber-500 focus:ring-offset-0 focus:outline-none cursor-pointer"
                              />
                              <span className="text-xs font-bold text-white/70 font-sans uppercase tracking-wider">
                                Only Show Fresh Crossovers (BUY Signals)
                              </span>
                            </label>

                            <div className="flex items-center gap-3">
                              <span className="text-xs font-bold text-white/70 font-sans uppercase tracking-wider">
                                Adaptive WFO Mode
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setAdaptiveWfo(!adaptiveWfo);
                                  setEmaScanHasRun(false);
                                  setEmaScanResults([]);
                                }}
                                className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                                  adaptiveWfo ? "bg-amber-500" : "bg-neutral-800"
                                }`}
                              >
                                <span
                                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                                    adaptiveWfo ? "translate-x-5" : "translate-x-0"
                                  }`}
                                />
                              </button>
                            </div>
                          </div>
                          <div className="flex items-center gap-3 w-full sm:w-auto">
                            <button
                              type="button"
                              onClick={() => {
                                setIsPastSignalsModalOpen(true);
                                fetchPastSignals();
                              }}
                              className="border border-white/10 bg-white/5 hover:bg-white/10 text-white py-2.5 px-6 rounded-xl text-xs font-black flex items-center justify-center gap-2 transition-all w-full sm:w-auto cursor-pointer active:scale-95"
                            >
                              <History className="h-4 w-4 text-amber-500" />
                              <span>See Past Signals</span>
                            </button>
                            <button
                              onClick={runEMACrossoverScan}
                              disabled={isEMAScanning}
                              className={`bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black py-2.5 px-6 rounded-xl text-xs font-black flex items-center justify-center gap-2 shadow-lg shadow-amber-500/15 transition-all w-full sm:w-auto cursor-pointer active:scale-95 ${
                                isEMAScanning ? "opacity-30 cursor-not-allowed" : ""
                              }`}
                            >
                              {isEMAScanning ? (
                                <>
                                  <span className="animate-spin inline-block h-3.5 w-3.5 border-2 border-black border-t-transparent rounded-full" />
                                  <span>Evaluating Combinations...</span>
                                </>
                              ) : (
                                <>
                                  <Search className="h-4 w-4" />
                                  <span>Run EMA Combinatorics Screen</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Error State Callout */}
                      {emaScanError && (
                        <div className="bg-rose-500/10 border border-rose-500/20 rounded-xl p-4 text-xs text-rose-450 text-left font-sans flex items-center gap-2.5">
                          <span className="h-2 w-2 rounded-full bg-rose-500 animate-ping"></span>
                          <span><b>System Alert:</b> {emaScanError}</span>
                        </div>
                      )}

                      {/* Summary Panel */}
                      {displayedResults.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                          <div className="bg-[#101014] rounded-2xl p-4 border border-white/5 flex flex-col justify-between">
                            <span className="text-[8px] text-white/30 uppercase font-bold tracking-widest font-mono">Segment Scanned</span>
                            <div className="flex items-baseline gap-2 mt-2">
                              <span className="text-xl font-black text-amber-500 font-sans uppercase">
                                {emaScanMarketCap} CAP SEGMENT
                              </span>
                            </div>
                            <span className="text-[10px] text-slate-400 mt-2 font-sans line-clamp-1">
                              Successfully evaluated against a 5-year sample base.
                            </span>
                          </div>

                          <div className="bg-[#101014] rounded-2xl p-4 border border-[#f59e0b]/25 flex flex-col justify-between">
                            <span className="text-[8px] text-[#f59e0b]/60 uppercase font-bold tracking-widest font-mono">Ranked Screen List</span>
                            <div className="flex items-baseline gap-2 mt-2">
                              <span className="text-2xl font-black text-white font-mono">{displayedResults.length}</span>
                              <span className="text-[10px] text-[#f59e0b] font-sans font-extrabold">(STRICT TOP 10 ACCURACY RANKED)</span>
                            </div>
                            <span className="text-[10px] text-slate-400 mt-2 font-sans line-clamp-1">
                              Filtered down based on combined winRate + profitFactor score.
                            </span>
                          </div>

                          <div className="bg-[#101014] rounded-2xl p-4 border border-white/5 flex flex-col justify-between">
                            <span className="text-[8px] text-white/30 uppercase font-bold tracking-widest font-mono">Average Win Rate (Accuracy)</span>
                            <div className="flex items-baseline gap-2 mt-2">
                              <span className="text-2xl font-black text-emerald-400 font-mono">
                                {(displayedResults.reduce((sum, r) => sum + r.bestCombo.winRate, 0) / displayedResults.length).toFixed(1)}%
                              </span>
                              <span className="text-[10px] text-emerald-500 font-sans font-bold">Accuracy</span>
                            </div>
                            <span className="text-[10px] text-slate-400 mt-2 font-sans line-clamp-1">
                              {adaptiveWfo 
                                ? "Representing the mean Walk-Forward optimized accuracy across selected symbols."
                                : "Representing the mean performance of optimized crossover period combinations."}
                            </span>
                          </div>
                        </div>
                      )}

                      {/* Main Ranked Table */}
                      {displayedResults.length > 0 && (
                        <div className="space-y-4">
                          <div className="bg-[#0e0e12] rounded-2xl border border-white/5 overflow-hidden shadow-2xl">
                            <div className="overflow-x-auto">
                              <table className="w-full text-left border-collapse font-sans text-xs">
                                <thead>
                                  <tr className="border-b border-white/10 text-white/40 text-[9px] uppercase tracking-wider font-extrabold bg-white/[0.01]">
                                    <th className="py-3 px-4 text-center">Rank</th>
                                    <th className="py-3 px-2">Symbol & Name</th>
                                    <th className="py-3 px-2 text-right">Price (INR)</th>
                                    <th className="py-3 px-2 text-right">{adaptiveWfo ? "Latest WFO Combo" : "Optimized Combination"}</th>
                                    <th className="py-3 px-2 text-right text-emerald-400 font-extrabold uppercase">{adaptiveWfo ? "📊 WFO Accuracy (Win %)" : "📊 Accuracy (Win %)"}</th>
                                    <th className="py-3 px-2 text-right">{adaptiveWfo ? "WFO Profit Factor" : "Profit Factor"}</th>
                                    <th className="py-3 px-2 text-right text-amber-500 font-bold uppercase">{adaptiveWfo ? "WFO Fit Score" : "Fitting Accuracy"}</th>
                                    <th className="py-3 px-2 text-right">{adaptiveWfo ? "WFO Trades" : "Triggers (5Y)"}</th>
                                    <th className="py-3 px-2 text-right">{adaptiveWfo ? "WFO Net Profit %" : "5Y Net Profit %"}</th>
                                    <th className="py-3 px-4 text-right">Crossover Signal Status</th>
                                    <th className="py-3 px-4 text-center">Actions</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-white/[0.03]">
                                  {displayedResults.map((item, index) => {
                                    return (
                                      <tr key={`ema-row-${item.symbol}`} className="hover:bg-white/[0.01] transition-colors">
                                        {/* Rank */}
                                        <td className="py-3.5 px-4 text-center font-bold">
                                          <span className={`inline-flex items-center justify-center h-5.5 w-5.5 rounded-full text-[10px] font-black ${
                                            index === 0 ? "bg-amber-500/20 text-amber-400 border border-amber-500/30" : 
                                            index === 1 ? "bg-slate-400/20 text-slate-300 border border-slate-400/30" :
                                            index === 2 ? "bg-amber-700/20 text-amber-600 border border-amber-700/30" :
                                            "bg-[#15151a] text-slate-400"
                                          }`}>
                                            {index + 1}
                                          </span>
                                        </td>

                                        {/* Symbol & Name */}
                                        <td className="py-3.5 px-2">
                                          <div className="flex flex-col">
                                            <span className="font-extrabold text-white text-xs">{item.symbol}</span>
                                            <span className="text-[10px] text-white/40 font-medium truncate max-w-[150px]">{item.name}</span>
                                          </div>
                                        </td>

                                        {/* Close */}
                                        <td className="py-3.5 px-2 text-right">
                                          <div className="flex flex-col items-end">
                                            <span className="font-bold text-white font-mono">₹{item.latestPrice?.toLocaleString("en-IN", { minimumFractionDigits: 1 })}</span>
                                            <span className={`text-[8px] font-mono font-bold ${item.changePercent >= 0 ? "text-emerald-400" : "text-rose-450"}`}>
                                              {item.changePercent >= 0 ? "+" : ""}{item.changePercent}%
                                            </span>
                                          </div>
                                        </td>

                                        {/* Combination */}
                                        <td className="py-3.5 px-2 text-right">
                                          <div className="flex flex-col items-end">
                                            <span className="font-extrabold text-white font-mono">{item.bestCombo.periodsString}</span>
                                            <div className="flex items-center gap-1.5 mt-0.5">
                                              {adaptiveWfo && (
                                                <span className="text-[7px] px-1 py-0.2 bg-amber-500/10 text-amber-400 border border-amber-500/20 rounded font-black tracking-widest font-mono uppercase">
                                                  WFO
                                                </span>
                                              )}
                                              <span className="text-[8px] uppercase font-bold text-white/30 tracking-tight">{item.bestCombo.type}</span>
                                            </div>
                                          </div>
                                        </td>

                                        {/* Win Rate (Accuracy) */}
                                        <td className="py-3.5 px-2 text-right text-emerald-400 font-mono font-bold text-xs">
                                          {item.bestCombo.winRate}%
                                        </td>

                                        {/* Profit Factor */}
                                        <td className="py-3.5 px-2 text-right font-mono text-white/80 font-bold">
                                          {item.bestCombo.profitFactor}x
                                        </td>

                                        {/* Fitting Accuracy */}
                                        <td className="py-3.5 px-2 text-right text-amber-500 font-mono font-black">
                                          {item.bestCombo.fittingAccuracy}%
                                        </td>

                                        {/* Triggers counts */}
                                        <td className="py-3.5 px-2 text-right text-white/60 font-mono">
                                          {item.bestCombo.totalTrades} trades
                                        </td>

                                        {/* Net Profit Percent */}
                                        <td className="py-3.5 px-2 text-right">
                                          <span className={`font-mono font-bold ${item.bestCombo.netProfitPercent >= 0 ? "text-emerald-400" : "text-rose-450"}`}>
                                            {item.bestCombo.netProfitPercent >= 0 ? "+" : ""}{item.bestCombo.netProfitPercent?.toLocaleString()}%
                                          </span>
                                        </td>

                                        {/* Active Status & Age */}
                                        <td className="py-3.5 px-4 text-right">
                                          <div className="flex flex-col items-end">
                                            <span className={`inline-flex px-2 py-0.5 rounded text-[8px] uppercase tracking-widest font-black leading-normal ${
                                              item.currentStatus.isCrossoverActive 
                                                ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 animate-pulse" 
                                                : "bg-[#181822] text-slate-400"
                                            }`}>
                                              {item.currentStatus.direction}
                                            </span>
                                            <span className="text-[8px] text-white/30 mt-0.5 block leading-tight font-sans">
                                              {item.currentStatus.signalLabel}
                                            </span>
                                          </div>
                                        </td>

                                        {/* Analyze Button */}
                                        <td className="py-3.5 px-4 text-center">
                                          <button
                                            onClick={() => {
                                              setSelectedRange("5y"); // set 5 year range
                                              setSelectedInterval("1d");
                                              setSelectedSymbol(item.symbol);
                                              setTickerInput(item.symbol);
                                              setActiveTab("chart");
                                            }}
                                            className="px-2.5 py-1 text-[9px] uppercase font-extrabold text-amber-500 hover:text-black hover:bg-amber-500 bg-amber-500/10 border border-amber-500/20 rounded-md transition-all cursor-pointer"
                                          >
                                            View Chart
                                          </button>
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          </div>

                          {/* Technical notice */}
                          <div className="bg-black/30 border border-white/5 rounded-xl p-4 text-[10px] text-white/40 leading-relaxed font-sans text-left space-y-1.5">
                            <span className="text-amber-500 font-bold uppercase tracking-wider text-[9px] block">
                              {adaptiveWfo ? "Adaptive Walk-Forward Optimization (WFO) Notes" : "Fitting Accuracy Formulation Notes"}
                            </span>
                            <p>
                              {adaptiveWfo ? (
                                <>
                                  In <b>Adaptive WFO Mode</b>, the system performs a rolling Walk-Forward Optimization. Every month, it dynamically re-optimizes the crossover periods using a 12-month lookback window. The backtest runs with optimized risk parameters: 3% Stop Loss, 3% Take Profit, 2.5x ATR trailing stop, RSI &ge; 45, and RVOL &ge; 1.5. This dynamically adapts to changing market regimes, avoiding static parameter decay.
                                </>
                              ) : (
                                <>
                                  To find the most reliable trend triggers, the system backtests all possible two (2-EMA) and three (3-EMA) periods against a 5-year daily candle data set. The Fitting Accuracy represents a combined normalized performance ratio of <b>Win Rate (50% weight)</b> and <b>Profit Factor (50% weight)</b>, penalized by low overall trade metrics (overfit protection factor). Ranking is evaluated with top-priority designated to those equities exhibiting an active bullish crossover in the latest days of trade, ensuring fresh actionable setups are prioritized.
                                </>
                              )}
                            </p>
                          </div>
                        </div>
                      )}

                      {/* Screener Empty Placeholder */}
                      {((emaScanResults.length === 0) || (showOnlyFreshCrossovers && displayedResults.length === 0)) && !isEMAScanning && (
                        <div className="bg-white/[0.01] rounded-2xl p-8 text-center border border-white/5 flex flex-col items-center justify-center space-y-4 py-16">
                          <div className="p-4 bg-white/5 text-amber-500 rounded-full border border-white/5">
                            <SlidersHorizontal className="h-6 w-6 animate-pulse" />
                          </div>
                          <div>
                            <h4 className="text-sm font-bold text-white/80 font-sans">
                              {showOnlyFreshCrossovers && emaScanResults.length > 0
                                ? "No Fresh Crossover BUY Signals Detected"
                                : !emaScanHasRun 
                                  ? "EMA Combinatorics Screener Ready" 
                                  : "No Stocks Met the 75% Fitting Accuracy Threshold"}
                            </h4>
                            <p className="text-[11px] text-white/45 max-w-sm mt-1 leading-relaxed font-sans">
                              {showOnlyFreshCrossovers && emaScanResults.length > 0
                                ? "None of the scanned stocks triggered a new bullish crossover BUY signal within the lookback window. Try scanning a larger segment or uncheck 'Only Show Fresh Crossovers'."
                                : !emaScanHasRun 
                                  ? "Select your desired Market Segment pool and trigger the batch backtester to run 120 separate crossover strategies per stock on historical daily candles."
                                  : "All scanned stocks in this pool had a fitting accuracy below 75%. Try expanding your pool size, changing the segment, or adjusting the start date range to find high-accuracy crossover setups."}
                            </p>
                          </div>
                        </div>
                      )}
                    </motion.div>
                  )}

                  {/* ANTIGRAVITY PLAYBOOK SCREENER VIEW */}
                  {activeTab === "playbookScreener" && (
                    <motion.div
                      key="playbook-screener-view"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 10 }}
                      className="space-y-6 w-full text-left"
                    >
                      {/* Playbook Screener Header Card */}
                      <div className="bg-[#111827]/40 backdrop-blur-md rounded-2xl p-6 border border-white/5 space-y-4 shadow-[0_4px_30px_rgba(0,0,0,0.4)]">
                        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                          <div className="space-y-1">
                            <h3 className="text-base font-extrabold text-white flex items-center gap-2">
                              <Zap className="h-5 w-5 text-emerald-400 animate-pulse" />
                              <span className="font-sans font-extrabold uppercase tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-emerald-400 to-emerald-600">AntiGravity High-Probability Strategy Playbook</span>
                            </h3>
                            <p className="text-[11px] text-white/50 leading-relaxed max-w-4xl">
                              This dashboard implements the mathematically optimized strategy ruleset. It scans Nifty 500 liquid equities on the selected date for fresh, daily bullish EMA crossovers, filtering for <b>historical accuracy &ge; 70%</b>, alignment with <b>institutional 200 EMA uptrends</b>, healthy momentum <b>(RSI 45 - 68)</b>, and matching <b>volume accumulation</b>. Target Profit (+6%) and Stop Loss (-2.5%) are set dynamically for each setup.
                            </p>
                          </div>
                        </div>

                        {/* Controls Row */}
                        <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-white/5">
                          <div className="flex items-center gap-4 flex-wrap">
                            <div className="flex flex-col gap-1">
                              <label className="text-[9px] uppercase font-bold text-white/40 tracking-wider">Date to Scan (YYYY-MM-DD)</label>
                              <input
                                type="text"
                                placeholder="YYYY-MM-DD (Optional)"
                                value={playbookScanDate}
                                onChange={(e) => setPlaybookScanDate(e.target.value)}
                                className="bg-[#101014] text-white text-xs border border-white/10 rounded-xl px-3 py-2 focus:outline-none focus:border-emerald-500/50 w-44 font-mono"
                              />
                            </div>
                          </div>

                          <div className="flex items-center gap-3">
                            <button
                              onClick={runPlaybookScan}
                              disabled={isPlaybookScanning}
                              className="bg-gradient-to-r from-emerald-600 to-emerald-500 hover:from-emerald-500 hover:to-emerald-400 disabled:from-emerald-800 disabled:to-emerald-900 text-black py-2.5 px-6 rounded-xl text-xs font-black flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/20 transition-all cursor-pointer disabled:cursor-not-allowed active:scale-95"
                            >
                              {isPlaybookScanning ? (
                                <>
                                  <span className="animate-spin inline-block h-3.5 w-3.5 border-2 border-black border-t-transparent rounded-full" />
                                  <span>Scanning Playbook...</span>
                                </>
                              ) : (
                                <>
                                  <Zap className="h-4 w-4 fill-current" />
                                  <span>Scan for Today's Best Trades</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Error State Callout */}
                      {playbookError && (
                        <div className="bg-rose-500/10 border border-rose-500/20 rounded-xl p-4 text-xs text-rose-450 text-left font-sans flex items-center gap-2.5">
                          <span className="h-2 w-2 rounded-full bg-rose-500 animate-ping"></span>
                          <span><b>System Alert:</b> {playbookError}</span>
                        </div>
                      )}

                      {/* Nifty Market Regime Banner */}
                      {playbookHasRun && (
                        <div className={`border rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 ${
                          playbookNiftyTrend === "BULLISH"
                            ? "bg-emerald-500/5 border-emerald-500/20"
                            : "bg-amber-500/5 border-amber-500/20"
                        }`}>
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className={`h-2.5 w-2.5 rounded-full ${
                                playbookNiftyTrend === "BULLISH" ? "bg-emerald-400" : "bg-amber-400"
                              } animate-pulse`} />
                              <span className="text-xs font-extrabold uppercase tracking-wider text-white">
                                Nifty 50 Trend Regime: <span className={playbookNiftyTrend === "BULLISH" ? "text-emerald-400" : "text-amber-400"}>{playbookNiftyTrend}</span>
                              </span>
                            </div>
                            <p className="text-[10px] text-white/50 leading-relaxed font-sans">
                              {playbookNiftyTrend === "BULLISH"
                                ? "Nifty is trading above its daily EMA 9 & 21. Action: Risk full position sizes (e.g., standard trade amount) on matching setups."
                                : "Nifty is in sideways or bearish territory. Action: Risk half position sizes (capital preservation mode) on matching setups."}
                            </p>
                          </div>
                          <div className="flex flex-col items-end shrink-0">
                            <span className="text-[8px] text-white/30 uppercase font-bold tracking-widest font-mono">Scan Date</span>
                            <span className="text-xs font-black text-white font-mono mt-1">{playbookDate}</span>
                          </div>
                        </div>
                      )}

                      {/* Display Matches */}
                      {playbookHasRun && playbookTrades.length > 0 && (
                        <div className="space-y-4">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                            {playbookTrades.map((trade) => (
                              <div key={`playbook-${trade.symbol}`} className="bg-[#111827]/40 backdrop-blur-md rounded-2xl p-5 border border-white/5 space-y-4 shadow-xl hover:border-emerald-500/20 transition-all flex flex-col justify-between">
                                <div className="space-y-3">
                                  {/* Ticker Row */}
                                  <div className="flex justify-between items-start">
                                    <div>
                                      <span className="inline-flex items-center gap-1.5 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded-md text-[9px] uppercase font-bold tracking-wide mb-1">
                                        Trigger: BUY at Open
                                      </span>
                                      <h4 className="text-base font-black text-white leading-tight font-sans tracking-wide">
                                        {trade.symbol}
                                      </h4>
                                    </div>
                                    <div className="text-right">
                                      <span className="text-[8px] text-white/30 uppercase font-bold tracking-widest font-mono">Accuracy</span>
                                      <span className="block text-sm font-black text-emerald-400 font-mono mt-0.5">
                                        {trade.accuracy}%
                                      </span>
                                    </div>
                                  </div>

                                  {/* Metric details */}
                                  <div className="grid grid-cols-3 gap-2 bg-black/25 rounded-xl p-3 border border-white/5">
                                    <div className="text-center">
                                      <span className="text-[8px] text-white/30 uppercase font-bold tracking-wider font-mono">Buy Price</span>
                                      <span className="block text-xs font-bold text-white font-mono mt-1">₹{trade.close}</span>
                                    </div>
                                    <div className="text-center">
                                      <span className="text-[8px] text-emerald-400/60 uppercase font-bold tracking-wider font-mono">Target (+6%)</span>
                                      <span className="block text-xs font-black text-emerald-400 font-mono mt-1">₹{trade.target}</span>
                                    </div>
                                    <div className="text-center">
                                      <span className="text-[8px] text-rose-400/60 uppercase font-bold tracking-wider font-mono">Stop Loss (-2.5%)</span>
                                      <span className="block text-xs font-black text-rose-400 font-mono mt-1">₹{trade.stopLoss}</span>
                                    </div>
                                  </div>

                                  {/* Filter Details */}
                                  <div className="flex flex-wrap gap-2 pt-1">
                                    <span className="bg-white/5 border border-white/5 rounded-md px-2 py-0.5 text-[9px] text-white/60 font-mono">
                                      Combo: {trade.combo}
                                    </span>
                                    <span className="bg-white/5 border border-white/5 rounded-md px-2 py-0.5 text-[9px] text-white/60 font-mono">
                                      RSI: {trade.rsi}
                                    </span>
                                    <span className="bg-white/5 border border-white/5 rounded-md px-2 py-0.5 text-[9px] text-white/60 font-mono">
                                      Volume: {trade.volMultiple}x avg
                                    </span>
                                  </div>

                                  {/* Rationale Text */}
                                  <p className="text-[10px] text-slate-400 leading-relaxed font-sans">
                                    {trade.reason}
                                  </p>
                                </div>

                                <div className="pt-4 border-t border-white/5 flex justify-between items-center mt-3">
                                  <span className="text-[9px] text-slate-500 font-bold uppercase tracking-wider">
                                    Risk-Reward: 2.40:1
                                  </span>
                                  <button
                                    onClick={() => {
                                      setSelectedRange("5y");
                                      setSelectedInterval("1d");
                                      setSelectedSymbol(trade.symbol);
                                      setTickerInput(trade.symbol);
                                      setActiveTab("chart");
                                    }}
                                    className="text-[9px] uppercase font-extrabold text-emerald-400 hover:text-black hover:bg-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-3 py-1 rounded-md transition-all cursor-pointer"
                                  >
                                    View Interactive Chart
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>

                          {/* Technical notice */}
                          <div className="bg-[#111827]/40 backdrop-blur-md border border-white/5 rounded-2xl p-4 text-[10px] text-white/40 leading-relaxed font-sans text-left space-y-1.5">
                            <span className="text-emerald-400 font-bold uppercase tracking-wider text-[9px] block">
                              Playbook Risk Management Note
                            </span>
                            <p>
                              This strategy operates on strict statistical probabilities verified historically over 2025 and 2026. Do not manually adjust target or stop loss prices. The edge relies on the <b>2.40:1 Risk-to-Reward ratio</b>. Keep maximum active portfolio holdings capped at <b>5 positions</b> at any single time.
                            </p>
                          </div>
                        </div>
                      )}

                      {/* Screener Empty Placeholder */}
                      {playbookHasRun && playbookTrades.length === 0 && !isPlaybookScanning && (
                        <div className="bg-[#111827]/20 rounded-2xl p-8 text-center border border-[#10b981]/10 flex flex-col items-center justify-center space-y-4 py-16 shadow-inner">
                          <div className="p-4 bg-white/5 text-amber-500 rounded-full border border-white/5">
                            <SlidersHorizontal className="h-6 w-6" />
                          </div>
                          <div>
                            <h4 className="text-sm font-bold text-white/80 font-sans">
                              No Strategy Triggers Found
                            </h4>
                            <p className="text-[11px] text-white/45 max-w-sm mt-1 leading-relaxed font-sans">
                              None of the scanned stocks met all criteria (Historical Win Rate &ge; 70%, Price &gt; 200 EMA, RSI between 45 and 68, and volume &ge; 1.0x average) on {playbookDate}. Protect your capital, maintain discipline, and wait for the next setup.
                            </p>
                          </div>
                        </div>
                      )}

                      {/* Not run yet Placeholder */}
                      {!playbookHasRun && !isPlaybookScanning && (
                        <div className="bg-[#111827]/20 rounded-2xl p-8 text-center border border-[#10b981]/10 flex flex-col items-center justify-center space-y-4 py-16 shadow-inner">
                          <div className="p-4 bg-white/5 text-emerald-400 rounded-full border border-white/5">
                            <Zap className="h-6 w-6 animate-pulse" />
                          </div>
                          <div>
                            <h4 className="text-sm font-bold text-white/80 font-sans">
                              Strategy Playbook Engine Ready
                            </h4>
                            <p className="text-[11px] text-white/45 max-w-sm mt-1 leading-relaxed font-sans">
                              Click the button above to run the strategy ruleset on the latest available market data and identify high-probability trades with defined profit targets and stop losses.
                            </p>
                          </div>
                        </div>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              )}
            </div>
          </div>
        </div>
      </main>

      <footer className="bg-[#0f0f12] border-t border-white/10 py-6 px-6 text-center text-xs text-slate-400 font-medium font-sans">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row justify-between items-center gap-3">
          <span>© {new Date().getFullYear()} IndusTerminal. High-Performance Historical Stock Fetcher Engine. Dynamic data courtesy of Yahoo Finance charts.</span>
          <div className="flex gap-4">
            <span className="hover:text-amber-500 transition-colors cursor-pointer font-mono text-[10px] uppercase tracking-wider">Listed Equities Only</span>
          </div>
        </div>
      </footer>

      {/* Past Signals Modal */}
      {isPastSignalsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm">
          <div className="bg-[#121216] border border-white/10 rounded-2xl w-full max-w-5xl max-h-[85vh] overflow-hidden flex flex-col shadow-2xl">
            {/* Modal Header */}
            <div className="flex justify-between items-center px-6 py-4 border-b border-white/5 bg-[#16161c]">
              <div className="flex items-center gap-2.5">
                <History className="h-5 w-5 text-amber-500" />
                <h3 className="text-sm font-black text-white uppercase tracking-wider font-sans">
                  See Past Signals Analysis
                </h3>
              </div>
              <button
                onClick={() => {
                  setIsPastSignalsModalOpen(false);
                  setPastSignalsResults([]);
                  setPastSignalsError(null);
                }}
                className="text-white/40 hover:text-white bg-white/5 hover:bg-white/10 px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer"
              >
                <span className="text-xs font-bold font-sans">✕</span>
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-6 overflow-y-auto space-y-6 flex-1 bg-[#0f0f12]">
              {/* Date Input Selector Row */}
              <div className="bg-[#16161c] border border-white/5 rounded-xl p-4 flex flex-col sm:flex-row items-end gap-4">
                <div className="flex-1 space-y-1.5 text-left">
                  <span className="block text-[10px] text-white/40 uppercase font-bold tracking-wider font-sans">Select Historical Date</span>
                  <input
                    type="date"
                    value={pastSignalsDate}
                    onChange={(e) => setPastSignalsDate(e.target.value)}
                    className="w-full bg-black/40 border border-white/10 rounded-xl px-3.5 py-2 text-xs font-semibold text-white focus:outline-none focus:ring-1 focus:ring-amber-500 [color-scheme:dark]"
                  />
                </div>
                <button
                  onClick={fetchPastSignals}
                  disabled={isFetchingPastSignals}
                  className="bg-amber-500 hover:bg-amber-400 text-black py-2.5 px-6 rounded-xl text-xs font-black flex items-center justify-center gap-2 shadow-lg shadow-amber-500/15 transition-all w-full sm:w-auto cursor-pointer active:scale-95 disabled:opacity-30 disabled:cursor-not-allowed font-sans uppercase tracking-wider"
                >
                  {isFetchingPastSignals ? (
                    <>
                      <span className="animate-spin inline-block h-3.5 w-3.5 border-2 border-black border-t-transparent rounded-full" />
                      <span>Scanning...</span>
                    </>
                  ) : (
                    <>
                      <Search className="h-4 w-4" />
                      <span>Fetch Signals</span>
                    </>
                  )}
                </button>
              </div>

              {/* Error Message */}
              {pastSignalsError && (
                <div className="bg-red-500/10 border border-red-500/20 text-red-400 rounded-xl p-4 text-xs font-medium font-sans flex items-center gap-2">
                  <span className="font-bold">⚠️ Error:</span>
                  <span>{pastSignalsError}</span>
                </div>
              )}

              {/* Holiday / Weekend Warning */}
              {!pastSignalsIsTradingDay && !isFetchingPastSignals && !pastSignalsError && (
                <div className="bg-amber-500/10 border border-amber-500/20 text-amber-400 rounded-xl p-4 text-xs font-medium font-sans flex items-center gap-2">
                  <span className="font-bold">⚠️ Note:</span>
                  <span>The selected date ({pastSignalsDate}) was a trading holiday or weekend. No candle data is available. Please select a valid trading day.</span>
                </div>
              )}

              {/* Results Table */}
              {pastSignalsResults.length > 0 && !isFetchingPastSignals && (
                <div className="space-y-4">
                  <div className="flex justify-between items-center">
                    <span className="text-xs font-bold text-white/50 uppercase tracking-wider font-sans">
                      Detected Crossover Signals ({pastSignalsResults.length})
                    </span>
                  </div>

                  <div className="border border-white/5 rounded-xl overflow-hidden bg-[#16161c]/40">
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left font-sans text-[11px]">
                        <thead>
                          <tr className="bg-[#16161c] border-b border-white/5 text-white/50 font-bold uppercase tracking-wider text-[10px]">
                            <th className="py-3.5 px-4">Trigger Date</th>
                            <th className="py-3.5 px-4">Stock</th>
                            <th className="py-3.5 px-4 text-center">Entry Price</th>
                            <th className="py-3.5 px-4 text-center">Best Combo</th>
                            <th className="py-3.5 px-4 text-center">Hist. Accuracy</th>
                            <th className="py-3.5 px-4 text-center">1-Week Return</th>
                            <th className="py-3.5 px-4 text-center">Return Till Now</th>
                            <th className="py-3.5 px-4 text-center">Exit (Slow EMA)</th>
                            <th className="py-3.5 px-4 text-center">Exit (Bearish Cross)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5">
                          {pastSignalsResults.map((s, idx) => (
                            <tr key={idx} className="hover:bg-white/[0.02] transition-colors">
                              <td className="py-3 px-4 text-white/60 font-medium font-mono">
                                {s.date}
                              </td>
                              <td className="py-3 px-4 font-bold text-white">
                                {s.symbol}
                              </td>
                              <td className="py-3 px-4 text-center font-semibold text-white/80">
                                ₹{s.entryPrice.toFixed(1)}
                              </td>
                              <td className="py-3 px-4 text-center text-white/70 font-mono">
                                EMA ({s.fast}, {s.slow})
                              </td>
                              <td className="py-3 px-4 text-center font-bold text-amber-500">
                                {s.accuracy.toFixed(1)}%
                              </td>
                              <td className={`py-3 px-4 text-center font-bold ${s.oneWeekReturn >= 0 ? "text-green-400" : "text-red-400"}`}>
                                {s.oneWeekReturn >= 0 ? "+" : ""}{s.oneWeekReturn.toFixed(2)}%
                              </td>
                              <td className={`py-3 px-4 text-center font-bold ${s.returnTillNow >= 0 ? "text-green-400" : "text-red-400"}`}>
                                {s.returnTillNow >= 0 ? "+" : ""}{s.returnTillNow.toFixed(2)}%
                              </td>
                              <td className="py-3 px-4 text-center space-y-0.5">
                                <div className="font-semibold text-white/80">
                                  {s.exitCloseDate === "LIVE" ? "LIVE" : s.exitCloseDate}
                                </div>
                                <div className={`text-[10px] font-bold ${s.exitClosePnl >= 0 ? "text-green-400" : "text-red-400"}`}>
                                  {s.exitClosePnl >= 0 ? "+" : ""}{s.exitClosePnl.toFixed(2)}%
                                </div>
                              </td>
                              <td className="py-3 px-4 text-center space-y-0.5">
                                <div className="font-semibold text-white/80">
                                  {s.exitCrossDate === "LIVE" ? "LIVE" : s.exitCrossDate}
                                </div>
                                <div className={`text-[10px] font-bold ${s.exitCrossPnl >= 0 ? "text-green-400" : "text-red-400"}`}>
                                  {s.exitCrossPnl >= 0 ? "+" : ""}{s.exitCrossPnl.toFixed(2)}%
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {pastSignalsResults.length === 0 && !isFetchingPastSignals && !pastSignalsError && pastSignalsIsTradingDay && (
                <div className="bg-white/[0.01] rounded-2xl p-8 text-center border border-white/5 flex flex-col items-center justify-center space-y-3 py-12">
                  <div className="p-3 bg-white/5 text-white/30 rounded-full border border-white/5">
                    <History className="h-5 w-5" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-white/70 font-sans uppercase tracking-wider">
                      No Bullish Crossovers Detected
                    </h4>
                    <p className="text-[10px] text-white/40 max-w-sm mt-1 leading-relaxed font-sans">
                      None of the stocks in the cached list triggered a new bullish crossover BUY signal on {pastSignalsDate}. Try picking another date.
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="flex justify-end px-6 py-4 border-t border-white/5 bg-[#16161c] gap-3">
              <button
                onClick={() => {
                  setIsPastSignalsModalOpen(false);
                  setPastSignalsResults([]);
                  setPastSignalsError(null);
                }}
                className="bg-white/5 hover:bg-white/10 border border-white/10 text-white py-2 px-5 rounded-xl text-xs font-bold cursor-pointer transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
