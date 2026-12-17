import React, { useState, useEffect } from 'react';
import { 
  Search, 
  Filter, 
  MapPin, 
  CheckCircle2, 
  Star, 
  LayoutGrid, 
  List, 
  SlidersHorizontal,
  Compass,
  ArrowUpDown,
  Building,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import { Business } from '../types';
import { PROVINCES, CATEGORIES } from '../data/gabonData';
import { BusinessCard } from './BusinessCard';
import { calculateDistanceKm } from '../utils/geo';

interface DirectoryViewProps {
  businesses: Business[];
  onSelectBusiness: (business: Business) => void;
  favorites: string[];
  onToggleFavorite: (id: string) => void;
  comparedBusinesses: Business[];
  onToggleCompare: (business: Business) => void;
  onRecordAction: (businessId: string, action: 'phone' | 'whatsapp' | 'route') => void;
  userCoords: { lat: number; lng: number } | null;
  onOpenMap: (province?: string, category?: string) => void;
  initialFilters?: {
    query?: string;
    province?: string;
    category?: string;
    trigger?: number;
  };
}

export const DirectoryView: React.FC<DirectoryViewProps> = ({
  businesses,
  onSelectBusiness,
  favorites,
  onToggleFavorite,
  comparedBusinesses,
  onToggleCompare,
  onRecordAction,
  userCoords,
  onOpenMap,
  initialFilters
}) => {
  const [search, setSearch] = useState(initialFilters?.query ?? '');
  const [selectedProvince, setSelectedProvince] = useState(initialFilters?.province ?? 'all');
  const [selectedCategory, setSelectedCategory] = useState(initialFilters?.category ?? 'all');
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [minRating, setMinRating] = useState<number>(0);
  const [sortBy, setSortBy] = useState<'rating' | 'views' | 'name' | 'distance'>('rating');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    if (!initialFilters) return;
    setSearch(initialFilters.query ?? '');
    setSelectedProvince(initialFilters.province ?? 'all');
    setSelectedCategory(initialFilters.category ?? 'all');
    setVerifiedOnly(false);
    setMinRating(0);
    setCurrentPage(1);
  }, [initialFilters?.trigger, initialFilters?.category, initialFilters?.province, initialFilters?.query]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, selectedProvince, selectedCategory, verifiedOnly, minRating, sortBy]);

  // Filter
  const filtered = businesses.filter(b => {
    if (search.trim()) {
      const q = search.toLowerCase();
      const matchName = b.name.toLowerCase().includes(q);
      const matchCity = b.location.city.toLowerCase().includes(q);
      const matchDistrict = b.location.district.toLowerCase().includes(q);
      const matchDesc = b.description.toLowerCase().includes(q);
      const matchService = b.details.services.some(s => s.toLowerCase().includes(q));
      const matchBranch = b.branches?.some(br => 
        br.name.toLowerCase().includes(q) ||
        br.location.city.toLowerCase().includes(q) ||
        br.location.district.toLowerCase().includes(q) ||
        br.location.address.toLowerCase().includes(q)
      );
      if (!matchName && !matchCity && !matchDistrict && !matchDesc && !matchService && !matchBranch) return false;
    }

    if (selectedProvince !== 'all') {
      const matchParent = b.location.provinceCode === selectedProvince;
      const matchBranchProvince = b.branches?.some(br => br.location.provinceCode === selectedProvince);
      if (!matchParent && !matchBranchProvince) return false;
    }
    if (selectedCategory !== 'all' && b.category !== selectedCategory) return false;
    if (verifiedOnly && b.status !== 'verified') return false;
    if (minRating > 0 && b.rating < minRating) return false;

    return true;
  });

  // Calculate distance & Sort
  const processed = filtered.map(b => {
    let distance: number | null = null;
    if (userCoords) {
      distance = calculateDistanceKm(
        userCoords.lat,
        userCoords.lng,
        b.location.coordinates.lat,
        b.location.coordinates.lng
      );
    }
    return { ...b, distance };
  }).sort((a, b) => {
    if (sortBy === 'distance' && a.distance !== null && b.distance !== null) {
      return a.distance - b.distance;
    }
    if (sortBy === 'views') {
      return (b.stats?.views || 0) - (a.stats?.views || 0);
    }
    if (sortBy === 'name') {
      return a.name.localeCompare(b.name);
    }
    return b.rating - a.rating;
  });

  const ITEMS_PER_PAGE = 24;
  const totalPages = Math.max(1, Math.ceil(processed.length / ITEMS_PER_PAGE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedBusinesses = processed.slice((safePage - 1) * ITEMS_PER_PAGE, safePage * ITEMS_PER_PAGE);

  const handlePageChange = (nextPage: number) => {
    setCurrentPage(Math.min(totalPages, Math.max(1, nextPage)));
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 md:px-6 lg:px-8 py-8 space-y-6">
      
      {/* Page Header */}
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
        <div>
          <h1 className="text-2xl md:text-3xl font-black text-slate-900 dark:text-slate-100 tracking-tight">
            Annuaire des Entreprises au Gabon
          </h1>
          <p className="text-xs md:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Trouvez les meilleurs prestataires, commerces et industries parmi {businesses.length} entreprises répertoriées.
          </p>
        </div>

        <button
          onClick={() => onOpenMap(selectedProvince, selectedCategory)}
          className="w-full md:w-auto min-h-[44px] md:min-h-0 px-4 py-2 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-950/90 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800/80 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 shadow-2xs"
        >
          <Compass className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          <span>Afficher sur la carte interactive</span>
        </button>
      </div>

      {/* Advanced Filter Bar */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          
          {/* Keyword search */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Nom, produit, service..."
              className="w-full min-h-[44px] md:min-h-0 pl-9 pr-3 py-2 text-base md:text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-xl focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
            />
          </div>

          {/* Province */}
          <div>
            <select
              value={selectedProvince}
              onChange={e => setSelectedProvince(e.target.value)}
              className="w-full min-h-[44px] md:min-h-0 px-3 py-2 text-base md:text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-semibold text-slate-700 dark:text-slate-200 focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
            >
              <option value="all">Toutes les provinces (9)</option>
              {PROVINCES.map(p => (
                <option key={p.id} value={p.id}>{p.name} ({p.capital})</option>
              ))}
            </select>
          </div>

          {/* Category */}
          <div>
            <select
              value={selectedCategory}
              onChange={e => setSelectedCategory(e.target.value)}
              className="w-full min-h-[44px] md:min-h-0 px-3 py-2 text-base md:text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-semibold text-slate-700 dark:text-slate-200 focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
            >
              <option value="all">Tous les secteurs (12)</option>
              {CATEGORIES.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          {/* Sort By */}
          <div>
            <select
              value={sortBy}
              onChange={e => setSortBy(e.target.value as any)}
              className="w-full min-h-[44px] md:min-h-0 px-3 py-2 text-base md:text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl font-semibold text-slate-700 dark:text-slate-200 focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
            >
              <option value="rating">Trier par : Meilleures notes</option>
              <option value="views">Trier par : Plus consultées</option>
              {userCoords && <option value="distance">Trier par : Proximité (km)</option>}
              <option value="name">Trier par : Nom alphabétique</option>
            </select>
          </div>
        </div>

        {/* Quick Toggles */}
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setVerifiedOnly(!verifiedOnly)}
              className={`min-h-[44px] md:min-h-0 px-3 py-1.5 rounded-lg border font-semibold flex items-center gap-1.5 transition-colors ${
                verifiedOnly
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300'
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Vérifiées uniquement</span>
            </button>

            <button
              onClick={() => setMinRating(minRating === 4.5 ? 0 : 4.5)}
              className={`min-h-[44px] md:min-h-0 px-3 py-1.5 rounded-lg border font-semibold flex items-center gap-1.5 transition-colors ${
                minRating >= 4.5
                  ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300'
                  : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
              <span>4.5 étoiles et plus</span>
            </button>

            {(search || selectedProvince !== 'all' || selectedCategory !== 'all' || verifiedOnly || minRating > 0) && (
              <button
                onClick={() => {
                  setSearch('');
                  setSelectedProvince('all');
                  setSelectedCategory('all');
                  setVerifiedOnly(false);
                  setMinRating(0);
                }}
                className="min-h-[44px] md:min-h-0 px-2 text-rose-600 dark:text-rose-400 hover:underline font-semibold"
              >
                Réinitialiser les filtres
              </button>
            )}
          </div>

          <div className="flex items-center gap-3">
            <span className="text-slate-500 dark:text-slate-400 font-medium">
              <strong className="text-slate-900 dark:text-slate-100">{processed.length}</strong> entreprise(s) trouvée(s)
            </span>

            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg">
              <button
                onClick={() => setViewMode('grid')}
                className={`min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 flex items-center justify-center p-1.5 rounded-md ${viewMode === 'grid' ? 'bg-white dark:bg-slate-700 shadow-2xs text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}`}
                title="Affichage grille"
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                onClick={() => setViewMode('list')}
                className={`min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 flex items-center justify-center p-1.5 rounded-md ${viewMode === 'list' ? 'bg-white dark:bg-slate-700 shadow-2xs text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}`}
                title="Affichage liste"
              >
                <List className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Directory Grid */}
      {processed.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-12 text-center space-y-3">
          <Building className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto" />
          <h3 className="font-bold text-base text-slate-800 dark:text-slate-100">
            Aucune entreprise ne correspond à votre recherche
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
            Essayez d'élargir votre recherche, de changer de province ou de réinitialiser vos filtres.
          </p>
        </div>
      ) : (
        <div className={`grid gap-5 ${
          viewMode === 'grid'
            ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
            : 'grid-cols-1'
        }`}>
          {paginatedBusinesses.map(biz => (
            <BusinessCard
              key={biz.id}
              business={biz}
              onSelect={onSelectBusiness}
              isFavorite={favorites.includes(biz.id)}
              onToggleFavorite={onToggleFavorite}
              isCompared={comparedBusinesses.some(c => c.id === biz.id)}
              onToggleCompare={onToggleCompare}
              onRecordAction={onRecordAction}
              distance={biz.distance}
            />
          ))}
        </div>
      )}

      {/* Pagination Bar */}
      {processed.length > ITEMS_PER_PAGE && (
        <div className="bg-white dark:bg-slate-900 p-3.5 md:p-4 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xs flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          <span className="text-slate-500 dark:text-slate-400 font-medium">
            Affichage <strong className="text-slate-900 dark:text-slate-100">{(safePage - 1) * ITEMS_PER_PAGE + 1}</strong>–<strong className="text-slate-900 dark:text-slate-100">{Math.min(safePage * ITEMS_PER_PAGE, processed.length)}</strong> sur <strong className="text-slate-900 dark:text-slate-100">{processed.length}</strong> entreprises
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => handlePageChange(safePage - 1)}
              className="min-h-[44px] md:min-h-0 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold disabled:opacity-40 cursor-pointer flex items-center gap-1 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Précédent</span>
            </button>
            <span className="px-3 py-1.5 font-mono font-bold text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 rounded-lg">
              Page {safePage} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => handlePageChange(safePage + 1)}
              className="min-h-[44px] md:min-h-0 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold disabled:opacity-40 cursor-pointer flex items-center gap-1 transition-colors"
            >
              <span>Suivant</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

    </div>
  );
};
