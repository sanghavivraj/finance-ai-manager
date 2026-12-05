import { formatINRExact } from '../../utils/currency.js';
import { useEffect, useState, useMemo } from 'react';
import api from '../../services/api.js';
import toast from 'react-hot-toast';
import confetti from 'canvas-confetti';
import { computePurchaseMetrics } from './pacing.js';

export const SIMULATION_LOADING_STEPS = [
  '🔍 Searching Amazon.in & Flipkart for live alternatives...',
  '📊 Analyzing current market prices & availability...',
  '💰 Calculating savings timeline & cushion impact...',
  '🎯 Building your personalized sacrifice plan...',
];

export const samplePurchases = [
  { item: 'Apple AirPods', amount: 14900, category: 'Shopping', icon: '🎧' },
  { item: 'Zara Trench Jacket', amount: 4990, category: 'Shopping', icon: '🧥' },
  { item: 'Mountain Bike', amount: 20000, category: 'Shopping', icon: '🚲' },
  { item: 'Weekend Staycation', amount: 11500, category: 'Entertainment', icon: '🏖️' },
  { item: 'Philips Air Fryer', amount: 6490, category: 'Shopping', icon: '🍳' },
  { item: 'Fine Dining Dinner', amount: 2800, category: 'Food', icon: '🍷' },
  { item: 'Flagship Smartphone', amount: 69900, category: 'Shopping', icon: '📱' },
];

/** All the state and actions of the "can I afford this?" wizard. */
export default function usePurchaseWizard({ onClose }) {
  const close = () => onClose();
  const [showFormulaModal, setShowFormulaModal] = useState(false);
  const [showFormulaTooltip, setShowFormulaTooltip] = useState(false);
  const [wizardStep, setWizardStep] = useState(1); // 1: Input & Market Price, 2: Smart Alternatives, 3: Timeline & Plan
  const [simItem, setSimItem] = useState('');
  const [simAmount, setSimAmount] = useState('');
  const [simCategory, setSimCategory] = useState('Shopping');
  const [marketData, setMarketData] = useState(null);
  const [isEstimatingMarket, setIsEstimatingMarket] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [simLoadingStepIndex, setSimLoadingStepIndex] = useState(0);
  const [simResult, setSimResult] = useState(null);
  const [targetMonths, setTargetMonths] = useState(1);

  // Cycle through status messages while calculating
  useEffect(() => {
    let interval;
    if (simulating) {
      setSimLoadingStepIndex(0);
      interval = setInterval(() => {
        setSimLoadingStepIndex((prev) => (prev + 1) % SIMULATION_LOADING_STEPS.length);
      }, 700);
    }
    return () => { if (interval) clearInterval(interval); };
  }, [simulating]);

  // 💡 AI Market Price Lookup — always fresh, no client-side cache
  // 💡 AI Market Price Lookup — always fresh with Indian Category Price Floor enforcement
  const handleMarketLookup = async (itemToLookup = simItem, priceToLookup = simAmount, forceSet = false) => {
    const query = itemToLookup?.trim();
    if (!query) return;

    const currentPrice = parseFloat(priceToLookup || 0);
    setIsEstimatingMarket(true);
    try {
      const res = await api.post('/budgets/market-estimate', { item: query, price: currentPrice });
      if (res.data) {
        setMarketData(res.data);
        const shouldUpdatePrice = forceSet || !simAmount || parseFloat(simAmount) <= 0 || res.data.isBelowFloor;
        if (shouldUpdatePrice && res.data.estimatedPrice) {
          setSimAmount(res.data.estimatedPrice.toString());
        }
        if (res.data.suggestedCategory) {
          setSimCategory(res.data.suggestedCategory);
        }
        if (res.data.isBelowFloor && res.data.floorWarning) {
          toast(res.data.floorWarning, { duration: 4000 });
        }
      }
    } catch (err) {
      console.warn('Market lookup error:', err);
    } finally {
      setIsEstimatingMarket(false);
    }
  };

  // 🛡️ Run Multi-Step Pre-Spend Purchase Check
  const handleRunFrictionCheck = async (e, targetStep = 2) => {
    e?.preventDefault();
    let amt = parseFloat(simAmount);
    if (!simItem.trim() || isNaN(amt) || amt <= 0) {
      toast.error('Please enter a valid item name and purchase amount.');
      return;
    }

    // Category Price Floor Guard: If user entered an unrealistically low price (e.g. ₹11 for bike)
    if (marketData?.isBelowFloor && marketData?.minFloor && amt < marketData.minFloor) {
      const benchmarkPrice = marketData.estimatedPrice || marketData.minFloor;
      toast(`Adjusting to realistic market benchmark of ${formatINRExact(benchmarkPrice)} for ${simItem.trim()}`);
      amt = benchmarkPrice;
      setSimAmount(benchmarkPrice.toString());
    }

    setSimulating(true);
    try {
      // Always fetch fresh market estimate for the exact item+price the user entered
      const [res, marketRes] = await Promise.all([
        api.post('/budgets/friction-check', {
          item: simItem.trim(),
          amount: amt,
          category: simCategory,
          timelineMonths: parseFloat(targetMonths || 1),
        }),
        api.post('/budgets/market-estimate', { item: simItem.trim(), price: amt }).catch(() => null),
      ]);

      if (res?.data) setSimResult(res.data);
      if (marketRes?.data) setMarketData(marketRes.data);
      setWizardStep(targetStep);
    } catch (err) {
      console.error('Purchase check error:', err);
      toast.error('Failed to evaluate purchase safety.');
    } finally {
      setSimulating(false);
    }
  };

  // ✨ Switch to AI-Recommended Alternative & Live Recalculate
  const handleSwitchAlternative = (alt) => {
    const newPrice = alt.price;
    const newPriceStr = newPrice.toString();
    setSimItem(alt.name);
    setSimAmount(newPriceStr);
    toast.success(`Switched to ${alt.name}! Saves ${formatINRExact(alt.savings)} 🎉`);
    try {
      confetti({
        particleCount: 40,
        spread: 60,
        origin: { y: 0.6 }
      });
    } catch (e) {}

    // Auto-recalculate friction check with new alternative price and transition to Step 3
    setSimulating(true);
    const frictionPromise = api.post('/budgets/friction-check', {
      item: alt.name,
      amount: newPrice,
      category: simCategory,
      timelineMonths: parseFloat(targetMonths || 1),
    });

    const marketPromise = api.post('/budgets/market-estimate', {
      item: alt.name,
      price: newPrice,
    }).catch(() => null);

    Promise.all([frictionPromise, marketPromise])
      .then(([res, marketRes]) => {
        if (res?.data) {
          setSimResult(res.data);
        }
        if (marketRes?.data) {
          setMarketData(marketRes.data);
        }
        setWizardStep(3);
      })
      .catch((err) => {
        console.error('Error switching alternative:', err);
        setWizardStep(3);
      })
      .finally(() => {
        setSimulating(false);
      });
  };

  const selectSamplePurchase = (sample) => {
    setSimItem(sample.item);
    setSimAmount(sample.amount.toString());
    setSimCategory(sample.category);
    setSimResult(null);
    setWizardStep(1);
    handleMarketLookup(sample.item, sample.amount);
  };

  // 🔄 UNFILTERED DIRECT AI ALTERNATIVES: Trusting backend completely without fake math scaling
  const dynamicAlternatives = useMemo(() => {
    if (!marketData?.alternatives || !Array.isArray(marketData.alternatives)) return [];
    return marketData.alternatives;
  }, [marketData]);

  const dynamicMetrics = useMemo(() => computePurchaseMetrics(simResult, targetMonths), [simResult, targetMonths]);

  return { close, dynamicAlternatives, dynamicMetrics, handleMarketLookup, handleRunFrictionCheck, handleSwitchAlternative, isEstimatingMarket, marketData, selectSamplePurchase, setIsEstimatingMarket, setMarketData, setShowFormulaModal, setShowFormulaTooltip, setSimAmount, setSimCategory, setSimItem, setSimLoadingStepIndex, setSimResult, setSimulating, setTargetMonths, setWizardStep, showFormulaModal, showFormulaTooltip, simAmount, simCategory, simItem, simLoadingStepIndex, simResult, simulating, targetMonths, wizardStep };
}
