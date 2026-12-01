import { useCallback, useState } from 'react';
import { ConfigurePrediction } from './components/ConfigurePrediction';
import { EarthExplorer } from './components/EarthExplorer';
import { Header } from './components/Header';
import { ImpactRecommendations } from './components/ImpactRecommendations';
import { LandingPage } from './components/LandingPage';
import { ResultsDashboard } from './components/ResultsDashboard';
import type {
  AoiSelection,
  PredictionCategoryId,
  PredictionResult,
  SatelliteArchiveInfo,
  WorkflowPage,
} from './types/geospatial';

export default function App() {
  const [currentPage, setCurrentPage] = useState<WorkflowPage>(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') return 'explorer';
    }
    return 'landing';
  });

  const [aoi, setAoi] = useState<AoiSelection | null>(null);
  const [satellite, setSatellite] = useState<SatelliteArchiveInfo | null>(null);
  const [baselineYear, setBaselineYear] = useState<number>(2018);
  const [targetYear, setTargetYear] = useState<number>(2032);
  const [selectedCategories, setSelectedCategories] = useState<PredictionCategoryId[]>([
    'land_transformation',
    'urban_expansion',
    'deforestation_vegetation',
  ]);
  const [predictionResult, setPredictionResult] = useState<PredictionResult | null>(null);
  const [isRunningPrediction, setIsRunningPrediction] = useState<boolean>(false);
  const [predictionError, setPredictionError] = useState<string | null>(null);

  const handleSelectAoi = useCallback((nextAoi: AoiSelection | null) => {
    setAoi(nextAoi);
    setSatellite(null);
    setPredictionResult(null);
    setPredictionError(null);
  }, []);

  const handleSatelliteLoaded = useCallback((info: SatelliteArchiveInfo) => {
    setSatellite(info);
  }, []);

  const handleNavigate = useCallback(
    (page: WorkflowPage) => {
      if (page === 'configure' && !aoi) return;
      if ((page === 'results' || page === 'impact') && !predictionResult) return;
      setCurrentPage(page);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [aoi, predictionResult],
  );

  const handleRunPrediction = useCallback(async () => {
    if (!aoi || !satellite) return;
    setIsRunningPrediction(true);
    setPredictionError(null);
    try {
      const resp = await fetch('/api/predict', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          aoi,
          satellite,
          baselineYear,
          targetYear,
          categories: selectedCategories,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Prediction request failed.');
      }
      setPredictionResult(data as PredictionResult);
      setCurrentPage('results');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setPredictionError(
        err instanceof Error ? err.message : 'Unable to complete land prediction.',
      );
    } finally {
      setIsRunningPrediction(false);
    }
  }, [aoi, satellite, baselineYear, targetYear, selectedCategories]);

  return (
    <div className="min-h-screen bg-[#060B16] text-slate-100">
      <Header
        currentPage={currentPage}
        onNavigate={handleNavigate}
        hasAoi={!!aoi}
        hasPrediction={!!predictionResult}
      />

      {currentPage === 'landing' && (
        <LandingPage onEnterExplorer={() => handleNavigate('explorer')} />
      )}

      {currentPage === 'explorer' && (
        <EarthExplorer
          aoi={aoi}
          onSelectAoi={handleSelectAoi}
          onContinue={() => handleNavigate('configure')}
        />
      )}

      {currentPage === 'configure' && aoi && (
        <ConfigurePrediction
          aoi={aoi}
          satellite={satellite}
          onSatelliteLoaded={handleSatelliteLoaded}
          baselineYear={baselineYear}
          onBaselineYearChange={setBaselineYear}
          targetYear={targetYear}
          onTargetYearChange={setTargetYear}
          selectedCategories={selectedCategories}
          onCategoriesChange={setSelectedCategories}
          isRunningPrediction={isRunningPrediction}
          predictionError={predictionError}
          onBackToExplorer={() => handleNavigate('explorer')}
          onRunPrediction={() => void handleRunPrediction()}
        />
      )}

      {currentPage === 'results' && predictionResult && (
        <ResultsDashboard
          result={predictionResult}
          onBackToConfig={() => handleNavigate('configure')}
          onContinueToImpact={() => handleNavigate('impact')}
        />
      )}

      {currentPage === 'impact' && predictionResult && (
        <ImpactRecommendations
          result={predictionResult}
          onBackToResults={() => handleNavigate('results')}
          onStartNewAnalysis={() => handleNavigate('explorer')}
        />
      )}
    </div>
  );
}
