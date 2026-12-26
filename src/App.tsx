import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
  Download,
  MonitorDown,
  Moon,
  RefreshCw,
  RotateCcw,
  Sun,
  TrendingUp,
} from 'lucide-react';
import { useInstallPrompt } from './lib/useInstallPrompt';
import type { FundFlowConfig, Language, ThemePreference } from './types';
import {
  buildTiersForRisk,
  generateTierAmounts,
  getRiskMeta,
  normalizeProbabilities,
  runMonteCarloSimulation,
  runScenarioAnalysis,
} from './lib/math';
import { formatCompactCurrency, formatCurrency, formatNumber, formatPercent } from './lib/format';
import {
  clearActiveConfig,
  loadActiveConfig,
  loadLanguage,
  loadTheme,
  saveActiveConfig,
  saveLanguage,
  saveTheme,
} from './lib/storage';
import { buildTextSummary, exportSimulationCSV, exportSimulationPDF } from './lib/export';
import { t } from './i18n';
import {
  DonorsByTierChart,
  ProbabilityDistributionChart,
  RevenueByTierChart,
  SimulationHistogramChart,
} from './components/Charts';

export function App() {
  const [config, setConfig] = useState<FundFlowConfig | null>(() => loadActiveConfig());
  const [lang, setLang] = useState<Language>(() => loadLanguage());
  const [theme, setTheme] = useState<ThemePreference>(() => loadTheme());
  const [seed, setSeed] = useState<number>(20261226);

  // Zero-state setup fields (always start empty)
  const [targetStr, setTargetStr] = useState('');
  const [audienceStr, setAudienceStr] = useState('');
  const [minStr, setMinStr] = useState('');
  const [maxStr, setMaxStr] = useState('');
  const [convStr, setConvStr] = useState('');
  const [setupError, setSetupError] = useState('');

  // Simple UI toggles
  const [tierTab, setTierTab] = useState<'prob' | 'donors' | 'rev'>('prob');
  const [showInputs, setShowInputs] = useState(false);
  const [showTiers, setShowTiers] = useState(false);
  const [copied, setCopied] = useState(false);

  const dict = t(lang);
  const { canInstall, showIosHint, dismissIosHint, triggerInstall } = useInstallPrompt();

  useEffect(() => {
    saveTheme(theme);
  }, [theme]);

  useEffect(() => {
    saveLanguage(lang);
  }, [lang]);

  useEffect(() => {
    if (config) saveActiveConfig(config);
  }, [config]);

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  const previewTiers = useMemo(() => {
    const mn = Number(minStr);
    const mx = Number(maxStr);
    if (!Number.isFinite(mn) || !Number.isFinite(mx) || mn <= 0 || mx < mn) return [];
    return generateTierAmounts(mn, mx, 'smart-50-100');
  }, [minStr, maxStr]);

  const summary = useMemo(() => {
    if (!config) return null;
    return runMonteCarloSimulation(config, undefined, seed);
  }, [config, seed]);

  const scenarios = useMemo(() => {
    if (!config) return [];
    return runScenarioAnalysis(config, seed + 17);
  }, [config, seed]);

  const handleStart = (e: React.FormEvent) => {
    e.preventDefault();
    const target = Number(targetStr);
    const audience = Number(audienceStr);
    const min = Number(minStr);
    const max = Number(maxStr);
    const conv = Number(convStr);

    if (
      !targetStr || !audienceStr || !minStr || !maxStr || !convStr ||
      target <= 0 || audience <= 0 || min <= 0 || max <= 0
    ) {
      setSetupError(dict.reqError);
      return;
    }
    if (max < min) {
      setSetupError(dict.minMaxError);
      return;
    }
    if (conv <= 0 || conv > 100) {
      setSetupError(dict.convError);
      return;
    }

    setSetupError('');
    const amounts = generateTierAmounts(min, max, 'smart-50-100');
    const startRisk = 25;
    setConfig({
      campaignName: 'FundFlow',
      currency: 'ETB',
      targetAmount: Math.round(target),
      audience: Math.round(audience),
      minDonation: Math.round(min),
      maxDonation: Math.round(max),
      conversionRate: Math.round(conv * 10) / 10,
      simulationRuns: 10000,
      riskLevel: startRisk,
      isCustomDistribution: false,
      intervalMode: 'smart-50-100',
      includeConversionUncertainty: false,
      conversionUncertaintyStd: 5,
      tiers: buildTiersForRisk(amounts, startRisk),
      conservativeOffset: 15,
      optimisticOffset: 15,
      customScenarioConversion: Math.min(100, Math.round(conv * 1.1)),
    });
    setSeed((s) => s + 1);
  };

  const handleRiskChange = (riskLevel: number) => {
    setConfig((prev) => {
      if (!prev) return prev;
      const amounts = prev.tiers.map((x) => x.amount).sort((a, b) => a - b);
      return {
        ...prev,
        riskLevel,
        isCustomDistribution: false,
        tiers: buildTiersForRisk(amounts, riskLevel),
      };
    });
  };

  const handleRangeUpdate = (min: number, max: number) => {
    setConfig((prev) => {
      if (!prev || min <= 0 || max < min) return prev;
      const amounts = generateTierAmounts(min, max, 'smart-50-100');
      return {
        ...prev,
        minDonation: Math.round(min),
        maxDonation: Math.round(max),
        isCustomDistribution: false,
        tiers: buildTiersForRisk(amounts, prev.riskLevel),
      };
    });
  };

  const handleTierProb = (id: string, val: number) => {
    const clean = Math.max(0, Math.min(100, Number.isFinite(val) ? val : 0));
    setConfig((prev) =>
      prev
        ? {
            ...prev,
            isCustomDistribution: true,
            tiers: prev.tiers.map((tier) =>
              tier.id === id ? { ...tier, probability: clean } : tier
            ),
          }
        : prev
    );
  };

  const handleNormalize = () => {
    setConfig((prev) => {
      if (!prev) return prev;
      const norm = normalizeProbabilities(prev.tiers.map((x) => x.probability));
      return {
        ...prev,
        tiers: prev.tiers.map((x, i) => ({ ...x, probability: norm[i] })),
      };
    });
  };

  const handleReset = () => {
    clearActiveConfig();
    setConfig(null);
    setTargetStr('');
    setAudienceStr('');
    setMinStr('');
    setMaxStr('');
    setConvStr('');
    setSetupError('');
    setShowInputs(false);
    setShowTiers(false);
  };

  const handleCopy = async () => {
    if (!config || !summary) return;
    const text = buildTextSummary(config, summary, scenarios);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  // --- ZERO-STATE SETUP SCREEN ---
  if (!config || !summary) {
    return (
      <div className="setup-page">
        <div className="setup-box">
          <div className="ff-header">
            <div className="ff-brand">
              <div className="ff-logo">
                <TrendingUp size={17} strokeWidth={2.5} />
              </div>
              <span>FundFlow</span>
            </div>
            <div className="ff-header-actions">
              {canInstall && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={triggerInstall}
                  title={dict.install}
                  aria-label={dict.install}
                >
                  <MonitorDown size={13} />
                  <span>{dict.install}</span>
                </button>
              )}
              <div className="seg" role="group" aria-label="Language">
                <button type="button" className={lang === 'en' ? 'active' : ''} onClick={() => setLang('en')}>
                  EN
                </button>
                <button type="button" className={lang === 'am' ? 'active' : ''} onClick={() => setLang('am')}>
                  አማ
                </button>
              </div>
              <button
                type="button"
                className="btn btn-icon"
                onClick={toggleTheme}
                aria-label="Toggle theme"
              >
                {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
              </button>
            </div>
          </div>

          {showIosHint && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={dismissIosHint}
              style={{ alignSelf: 'center', fontSize: 12, color: 'var(--accent-text)' }}
            >
              {dict.iosInstallHint} ×
            </button>
          )}

          <form className="setup-card" onSubmit={handleStart} noValidate>
            <div className="row-2">
              <div className="field">
                <label htmlFor="s-target">{dict.target}</label>
                <div className="input-wrap">
                  <input
                    id="s-target"
                    type="number"
                    min="1"
                    inputMode="numeric"
                    className="input has-unit"
                    placeholder="0"
                    value={targetStr}
                    onChange={(e) => setTargetStr(e.target.value)}
                  />
                  <span className="unit">ETB</span>
                </div>
              </div>
              <div className="field">
                <label htmlFor="s-audience">{dict.audience}</label>
                <input
                  id="s-audience"
                  type="number"
                  min="1"
                  inputMode="numeric"
                  className="input"
                  placeholder="0"
                  value={audienceStr}
                  onChange={(e) => setAudienceStr(e.target.value)}
                />
              </div>
            </div>

            <div className="row-2">
              <div className="field">
                <label htmlFor="s-min">{dict.min}</label>
                <div className="input-wrap">
                  <input
                    id="s-min"
                    type="number"
                    min="1"
                    inputMode="numeric"
                    className="input has-unit"
                    placeholder="50"
                    value={minStr}
                    onChange={(e) => setMinStr(e.target.value)}
                  />
                  <span className="unit">ETB</span>
                </div>
              </div>
              <div className="field">
                <label htmlFor="s-max">{dict.max}</label>
                <div className="input-wrap">
                  <input
                    id="s-max"
                    type="number"
                    min="1"
                    inputMode="numeric"
                    className="input has-unit"
                    placeholder="2000"
                    value={maxStr}
                    onChange={(e) => setMaxStr(e.target.value)}
                  />
                  <span className="unit">ETB</span>
                </div>
              </div>
            </div>

            <div className="field">
              <label htmlFor="s-conv">{dict.conv}</label>
              <div className="input-wrap">
                <input
                  id="s-conv"
                  type="number"
                  min="1"
                  max="100"
                  step="0.5"
                  inputMode="decimal"
                  className="input has-unit"
                  placeholder="0"
                  value={convStr}
                  onChange={(e) => setConvStr(e.target.value)}
                />
                <span className="unit">%</span>
              </div>
            </div>

            {previewTiers.length > 0 && (
              <div className="chips" aria-label="Generated donation intervals">
                {previewTiers.slice(0, 24).map((amt, i) => (
                  <span key={amt} className={`chip ${i === 0 ? 'first' : ''}`}>
                    {amt.toLocaleString()}
                  </span>
                ))}
                {previewTiers.length > 24 && (
                  <span className="chip">+{previewTiers.length - 24}</span>
                )}
              </div>
            )}

            {setupError && <div className="err-msg">{setupError}</div>}

            <button type="submit" className="btn btn-primary">
              {dict.calculate}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // --- CLEAN SINGLE-SCREEN DASHBOARD ---
  const meta = getRiskMeta(config.riskLevel, config.isCustomDistribution);
  const riskLabel =
    meta.key === 'custom'
      ? dict.custom
      : meta.key === 'low'
        ? dict.low
        : meta.key === 'medium'
          ? dict.medium
          : dict.high;

  const pct = config.targetAmount > 0 ? (summary.expectedTotal / config.targetAmount) * 100 : 0;
  const fillCls =
    summary.targetProbability >= 75 ? '' : summary.targetProbability >= 35 ? 'warn' : 'danger';
  const oddsColor =
    summary.targetProbability >= 75
      ? 'var(--accent-text)'
      : summary.targetProbability >= 35
        ? 'var(--warn-text)'
        : 'var(--danger-text)';
  const probSum = Math.round(config.tiers.reduce((a, b) => a + b.probability, 0) * 100) / 100;
  const sumOk = Math.abs(probSum - 100) < 0.05;

  return (
    <div className="ff-shell">
      {/* Slim Top Header */}
      <header className="ff-header">
        <div className="ff-brand">
          <div className="ff-logo">
            <TrendingUp size={17} strokeWidth={2.5} />
          </div>
          <span>FundFlow</span>
        </div>

        <div className="ff-header-actions">
          {canInstall && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={triggerInstall}
              title={dict.install}
              aria-label={dict.install}
            >
              <MonitorDown size={13} />
              <span>{dict.install}</span>
            </button>
          )}
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setSeed(Math.floor(Math.random() * 1_000_000_000))}
            aria-label={dict.rerun}
            title={dict.rerun}
          >
            <RefreshCw size={13} />
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={handleReset}
            title={dict.newCalc}
          >
            <RotateCcw size={13} />
            <span>{dict.newCalc}</span>
          </button>
          <div className="seg" role="group" aria-label="Language">
            <button type="button" className={lang === 'en' ? 'active' : ''} onClick={() => setLang('en')}>
              EN
            </button>
            <button type="button" className={lang === 'am' ? 'active' : ''} onClick={() => setLang('am')}>
              አማ
            </button>
          </div>
          <button
            type="button"
            className="btn btn-icon"
            style={{ height: 30, width: 30 }}
            onClick={toggleTheme}
            aria-label="Toggle theme"
          >
            {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
          </button>
        </div>
      </header>

      {showIosHint && (
        <button
          type="button"
          className="btn btn-sm"
          onClick={dismissIosHint}
          style={{ alignSelf: 'flex-end', fontSize: 12, color: 'var(--accent-text)' }}
        >
          {dict.iosInstallHint} ×
        </button>
      )}

      {/* Top Risk Slider */}
      <section className="card risk-card">
        <div className="risk-head">
          <label htmlFor="main-risk" className="card-title">
            {dict.risk}
          </label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className={`risk-pill ${meta.tone}`}>
              {riskLabel}
              {!config.isCustomDistribution && ` · ${config.riskLevel}%`}
            </span>
            {config.isCustomDistribution && (
              <button type="button" className="btn btn-sm" onClick={() => handleRiskChange(config.riskLevel)}>
                {dict.risk}
              </button>
            )}
          </div>
        </div>
        <input
          id="main-risk"
          type="range"
          min={0}
          max={100}
          step={1}
          value={config.riskLevel}
          onChange={(e) => handleRiskChange(Number(e.target.value))}
          className="ff-slider is-risk"
          aria-valuetext={`${riskLabel} ${config.riskLevel}%`}
        />
        <div className="risk-ends">
          <span>{dict.smallGifts}</span>
          <span>{dict.bigGifts}</span>
        </div>
      </section>

      {/* 6 Crisp KPI Tiles */}
      <section className="kpi-grid" aria-label="Results">
        <div className="kpi">
          <span className="kpi-label">{dict.expected}</span>
          <span className="kpi-val">{formatCompactCurrency(summary.expectedTotal, config.currency)}</span>
          <span className="kpi-sub">{formatPercent(pct, 0)}</span>
        </div>
        <div className="kpi">
          <span className="kpi-label">{dict.odds}</span>
          <span className="kpi-val" style={{ color: oddsColor }}>
            {formatPercent(summary.targetProbability, 1)}
          </span>
          <span className="kpi-sub">{formatNumber(summary.runs)}</span>
        </div>
        <div className="kpi">
          <span className="kpi-label">{dict.avgGift}</span>
          <span className="kpi-val">{formatCurrency(summary.expectedDonationPerDonor, config.currency, 0)}</span>
          <span className="kpi-sub">±{formatNumber(summary.donorStdDev)}</span>
        </div>
        <div className="kpi">
          <span className="kpi-label">{dict.donors}</span>
          <span className="kpi-val">{formatNumber(summary.expectedDonors)}</span>
          <span className="kpi-sub">/ {formatNumber(config.audience)} ({formatPercent(config.conversionRate, 0)})</span>
        </div>
        <div className="kpi">
          <span className="kpi-label">{dict.need90}</span>
          <span className="kpi-val">{formatNumber(summary.donorsNeededP90)}</span>
          <span className="kpi-sub">{formatNumber(summary.viewersNeededP90)} {dict.viewers}</span>
        </div>
        <div className="kpi">
          <span className="kpi-label">{dict.target}</span>
          <span className="kpi-val">{formatCompactCurrency(config.targetAmount, config.currency)}</span>
          <span className="kpi-sub">
            {summary.gapToTarget >= 0 ? '+' : ''}
            {formatCompactCurrency(summary.gapToTarget, config.currency)}
          </span>
        </div>
      </section>

      {/* Progress Bar */}
      <div className="progress-track" role="progressbar" aria-valuenow={Math.min(100, Math.round(pct))} aria-valuemin={0} aria-valuemax={100}>
        <div className={`progress-fill ${fillCls}`} style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
      </div>

      {/* 2 Clean Charts */}
      <section className="charts-grid">
        <div className="card">
          <div className="card-head">
            <span className="card-title">{dict.outcomes}</span>
            <span className="mono" style={{ fontSize: 11.5, color: 'var(--muted)' }}>
              {formatCompactCurrency(summary.p10, '')} – {formatCompactCurrency(summary.p90, config.currency)}
            </span>
          </div>
          <SimulationHistogramChart
            bins={summary.histogram}
            target={config.targetAmount}
            currency={config.currency}
          />
        </div>

        <div className="card">
          <div className="card-head">
            <span className="card-title">{dict.tierView}</span>
            <div className="seg">
              <button
                type="button"
                className={tierTab === 'prob' ? 'active' : ''}
                onClick={() => setTierTab('prob')}
              >
                {dict.probTab}
              </button>
              <button
                type="button"
                className={tierTab === 'donors' ? 'active' : ''}
                onClick={() => setTierTab('donors')}
              >
                {dict.donorsTab}
              </button>
              <button
                type="button"
                className={tierTab === 'rev' ? 'active' : ''}
                onClick={() => setTierTab('rev')}
              >
                {dict.revTab}
              </button>
            </div>
          </div>
          {tierTab === 'prob' && (
            <ProbabilityDistributionChart tiers={summary.tierBreakdown} currency={config.currency} />
          )}
          {tierTab === 'donors' && (
            <DonorsByTierChart tiers={summary.tierBreakdown} currency={config.currency} />
          )}
          {tierTab === 'rev' && (
            <RevenueByTierChart tiers={summary.tierBreakdown} currency={config.currency} />
          )}
        </div>
      </section>

      {/* Collapsible Inputs */}
      <section className="card" style={{ padding: '12px 14px' }}>
        <button
          type="button"
          className="card-head"
          onClick={() => setShowInputs((v) => !v)}
          style={{ width: '100%', background: 'none', border: 0, cursor: 'pointer', padding: 0 }}
        >
          <span className="card-title">{dict.edit}</span>
          {showInputs ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>

        {showInputs && (
          <div className="inline-controls">
            <div className="field">
              <label htmlFor="e-target">{dict.target}</label>
              <input
                id="e-target"
                type="number"
                className="input mini-input"
                value={config.targetAmount}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (v > 0) setConfig({ ...config, targetAmount: v });
                }}
              />
            </div>
            <div className="field">
              <label htmlFor="e-aud">{dict.audience}</label>
              <input
                id="e-aud"
                type="number"
                className="input mini-input"
                value={config.audience}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (v > 0) setConfig({ ...config, audience: Math.round(v) });
                }}
              />
            </div>
            <div className="field">
              <label htmlFor="e-min">{dict.min} / {dict.max}</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  id="e-min"
                  type="number"
                  className="input mini-input"
                  value={config.minDonation}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (v > 0 && v <= config.maxDonation) handleRangeUpdate(v, config.maxDonation);
                  }}
                />
                <input
                  aria-label={dict.max}
                  type="number"
                  className="input mini-input"
                  value={config.maxDonation}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (v >= config.minDonation) handleRangeUpdate(config.minDonation, v);
                  }}
                />
              </div>
            </div>
            <div className="field">
              <label htmlFor="e-conv">{dict.conv}</label>
              <input
                id="e-conv"
                type="number"
                min="1"
                max="100"
                step="0.5"
                className="input mini-input"
                value={config.conversionRate}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (v >= 1 && v <= 100) setConfig({ ...config, conversionRate: v });
                }}
              />
            </div>
          </div>
        )}
      </section>

      {/* Collapsible Tier Table */}
      <section className="card" style={{ padding: '12px 14px' }}>
        <div className="card-head">
          <button
            type="button"
            onClick={() => setShowTiers((v) => !v)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              background: 'none',
              border: 0,
              cursor: 'pointer',
              padding: 0,
              flex: 1,
              textAlign: 'start',
            }}
          >
            <span className="card-title">
              {dict.tierView} ({config.tiers.length})
            </span>
            <span className="mono" style={{ fontSize: 11.5, color: sumOk ? 'var(--accent-text)' : 'var(--danger-text)' }}>
              {formatPercent(probSum, 1)}
            </span>
          </button>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            {!sumOk && (
              <button type="button" className="btn btn-sm" onClick={handleNormalize}>
                {dict.normalize}
              </button>
            )}
            <button
              type="button"
              className="btn btn-icon"
              style={{ width: 28, height: 28 }}
              onClick={() => setShowTiers((v) => !v)}
              aria-label="Toggle tier table"
            >
              {showTiers ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </button>
          </div>
        </div>

        {showTiers && (
          <div className="table-wrap">
            <table className="t">
              <thead>
                <tr>
                  <th>{dict.amount}</th>
                  <th className="col-hide-sm">{dict.risk}</th>
                  <th className="num">{dict.prob}</th>
                  <th className="num">{dict.donors}</th>
                  <th className="num">{dict.revenue}</th>
                </tr>
              </thead>
              <tbody>
                {config.tiers.map((tier, idx) => {
                  const bd = summary.tierBreakdown[idx];
                  return (
                    <tr key={tier.id}>
                      <td className="mono" style={{ fontWeight: 600 }}>
                        {formatNumber(tier.amount)}
                      </td>
                      <td className="col-hide-sm" style={{ width: 160 }}>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={0.1}
                          value={tier.probability}
                          onChange={(e) => handleTierProb(tier.id, Number(e.target.value))}
                          className="ff-slider"
                          style={{ '--slider-progress': `${tier.probability}%` } as React.CSSProperties}
                          aria-label={`${tier.amount} probability`}
                        />
                      </td>
                      <td className="num">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step={0.1}
                          className="input mini-input"
                          style={{ width: 68, textAlign: 'end' }}
                          value={tier.probability}
                          onChange={(e) => handleTierProb(tier.id, Number(e.target.value))}
                          aria-label={`${tier.amount} %`}
                        />
                      </td>
                      <td className="num">{bd ? formatNumber(bd.expectedDonors) : '0'}</td>
                      <td className="num">{bd ? formatCompactCurrency(bd.expectedRevenue, config.currency) : '0'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Slim Bottom Export Bar */}
      <footer className="bottom-bar">
        <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{dict.noData}</span>
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => exportSimulationCSV(config, summary, scenarios)}
          >
            <Download size={13} />
            <span>CSV</span>
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => exportSimulationPDF(config, summary, scenarios)}
          >
            <Download size={13} />
            <span>PDF</span>
          </button>
          <button type="button" className="btn btn-sm" onClick={handleCopy}>
            {copied ? <Check size={13} /> : <Copy size={13} />}
            <span>{copied ? 'OK' : 'Copy'}</span>
          </button>
        </div>
      </footer>
    </div>
  );
}

export default App;
