import React, { useState } from 'react';
import { 
  MapPin, 
  Search, 
  Sparkles, 
  PlusCircle, 
  Layers, 
  Tag, 
  Map as MapIcon, 
  Building, 
  ShieldCheck, 
  User, 
  Menu, 
  X, 
  Scale, 
  Cpu, 
  ChevronDown,
  Lock,
  LogOut,
  UserCheck,
  Sun,
  Moon
} from 'lucide-react';
import { UserAccount } from '../types';

interface NavbarProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  currentUser: UserAccount;
  setCurrentUser: React.Dispatch<React.SetStateAction<UserAccount>>;
  onOpenAiAssistant: () => void;
  onOpenRegisterModal: () => void;
  onOpenAuthModal: (role?: 'business_owner' | 'admin') => void;
  onLogout: () => void;
  comparisonCount: number;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  setActiveTab,
  currentUser,
  setCurrentUser,
  onOpenAiAssistant,
  onOpenRegisterModal,
  onOpenAuthModal,
  onLogout,
  comparisonCount,
  theme,
  onToggleTheme
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);

  const navLinks = [
    { id: 'home', label: 'Accueil', icon: Building },
    { id: 'map', label: 'Carte du Gabon', icon: MapIcon },
    { id: 'directory', label: 'Annuaire', icon: Search },
    { id: 'provinces', label: '9 Provinces', icon: Layers },
    { id: 'promotions', label: 'Offres & Actus', icon: Tag },
    { id: 'agents', label: 'Équipe Multi-Agents', icon: Cpu },
  ];

  return (
    <header className="sticky top-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 transition-colors duration-200">
      {/* Gabon Flag Ribbon */}
      <div className="h-1.5 w-full flex">
        <div className="h-full w-1/3 bg-[#009e60]" title="Vert - Forêts du Gabon"></div>
        <div className="h-full w-1/3 bg-[#fcd116]" title="Jaune - Soleil et dynamisme"></div>
        <div className="h-full w-1/3 bg-[#3a75c4]" title="Bleu - Océan Atlantique"></div>
      </div>

      <div className="max-w-[1600px] mx-auto px-2.5 md:px-4 lg:px-6">
        <div className="flex items-center justify-between min-h-16 py-2 gap-1.5 md:gap-2 lg:gap-3">
          
          {/* Logo & Platform Name */}
          <div 
            onClick={() => setActiveTab('home')}
            className="flex items-center gap-1.5 md:gap-2.5 cursor-pointer group min-w-0 flex-1 md:flex-initial md:shrink-0"
          >
            <div className="w-8 h-8 md:w-9 md:h-9 xl:w-10 xl:h-10 rounded-xl bg-gradient-to-tr from-emerald-600 via-emerald-500 to-teal-600 flex items-center justify-center text-white shadow-md shadow-emerald-500/20 group-hover:scale-105 transition-transform shrink-0">
              <MapPin className="w-4 h-4 xl:w-5 xl:h-5 text-amber-300" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="font-extrabold text-[13px] sm:text-sm md:text-base xl:text-lg tracking-tight text-slate-900 dark:text-slate-100 group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition-colors truncate md:whitespace-nowrap">
                  GABON<span className="text-emerald-600 dark:text-emerald-400 ml-1">BUSINESS MAP</span>
                </span>
                <span className="hidden md:inline-block bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-400 text-[10px] font-bold px-1.5 py-0.5 rounded border border-emerald-200/60 dark:border-emerald-800/70 uppercase shrink-0">
                  Officiel
                </span>
              </div>
              <p className="text-[10px] xl:text-[11px] text-slate-500 dark:text-slate-400 hidden md:block whitespace-nowrap">
                Annuaire & Cartographie des Entreprises au Gabon
              </p>
            </div>
          </div>

          {/* Desktop Navigation Links */}
          <nav className="hidden lg:flex flex-1 min-w-0 flex-wrap items-center justify-center gap-1">
            {navLinks.map(link => {
              const Icon = link.icon;
              const isActive = activeTab === link.id;
              return (
                <button
                  key={link.id}
                  onClick={() => setActiveTab(link.id)}
                  className={`flex items-center gap-1.5 px-2 xl:px-2.5 py-1.5 text-xs xl:text-[13px] font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-400 border border-emerald-200/50 dark:border-emerald-800/70 shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100/70 dark:hover:bg-slate-800/80'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 xl:w-4 xl:h-4 shrink-0 ${isActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400 dark:text-slate-500'}`} />
                  <span>{link.label}</span>
                </button>
              );
            })}

            {/* Comparateur badge */}
            {comparisonCount > 0 && (
              <button
                onClick={() => setActiveTab('comparator')}
                className={`flex items-center gap-1.5 px-2 xl:px-2.5 py-1.5 text-xs xl:text-[13px] font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 ${
                  activeTab === 'comparator'
                    ? 'bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-800'
                    : 'text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50'
                }`}
              >
                <Scale className="w-3.5 h-3.5 xl:w-4 xl:h-4 shrink-0" />
                <span>Comparer</span>
                <span className="bg-blue-600 text-white text-xs px-1.5 py-0.2 rounded-full font-bold">
                  {comparisonCount}
                </span>
              </button>
            )}
          </nav>

          {/* Right Action Buttons */}
          <div className="flex items-center gap-1 md:gap-2 shrink-0">
            {/* Theme Toggle Button */}
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'dark' ? 'Passer au thème clair' : 'Passer au thème sombre'}
              title={theme === 'dark' ? 'Passer au thème clair' : 'Passer au thème sombre'}
              className="min-h-[40px] min-w-[40px] md:min-h-0 md:min-w-0 flex items-center justify-center p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-amber-300 hover:bg-slate-100 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-amber-200 transition-colors shrink-0"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {/* Assistant IA CTA */}
            <button
              onClick={onOpenAiAssistant}
              className="relative inline-flex items-center justify-center gap-1 md:gap-1.5 min-h-[40px] md:min-h-0 px-2 md:px-2.5 xl:px-3 py-1.5 xl:py-2 text-xs xl:text-[13px] font-bold whitespace-nowrap shrink-0 text-slate-900 bg-gradient-to-r from-amber-100 via-amber-200 to-yellow-100 hover:from-amber-200 hover:to-yellow-200 dark:from-amber-400/90 dark:via-amber-300 dark:to-yellow-300 dark:hover:from-amber-300 dark:hover:to-yellow-200 rounded-lg border border-amber-300 dark:border-amber-400 shadow-xs transition-all hover:scale-[1.02] active:scale-[0.98]"
              title="Poser une question à l'Assistant IA du Gabon"
            >
              <Sparkles className="w-3.5 h-3.5 md:w-4 md:h-4 text-amber-700 animate-pulse shrink-0" />
              <span className="hidden md:inline">Assistant IA</span>
              <span className="md:hidden">IA</span>
              <span className="flex h-2 w-2 relative shrink-0">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
              </span>
            </button>

            {/* Register Business CTA */}
            <button
              onClick={onOpenRegisterModal}
              className="hidden md:inline-flex items-center gap-1.5 px-2.5 xl:px-3 py-1.5 xl:py-2 text-xs xl:text-[13px] font-semibold whitespace-nowrap shrink-0 text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-xs shadow-emerald-600/30 transition-all hover:scale-[1.02] active:scale-[0.98]"
            >
              <PlusCircle className="w-4 h-4 shrink-0" />
              <span>Référencer mon entreprise</span>
            </button>

            {/* Authentication & Role State (Desktop & Tablet >= 768px) */}
            {currentUser.role === 'visitor' ? (
              <button
                onClick={() => onOpenAuthModal('business_owner')}
                className="hidden md:inline-flex items-center gap-1.5 px-2.5 xl:px-3 py-1.5 xl:py-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 transition-colors shadow-2xs whitespace-nowrap shrink-0"
                title="Connexion Espace Pro"
              >
                <Lock className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                <span>Espace Pro</span>
              </button>
            ) : currentUser.role === 'admin' ? (
              <div className="hidden md:flex items-center gap-1.5 shrink-0">
                <button
                  onClick={() => setActiveTab('admin_dashboard')}
                  className={`px-2.5 xl:px-3 py-1.5 xl:py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    activeTab === 'admin_dashboard'
                      ? 'bg-rose-600 text-white shadow-xs'
                      : 'bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/90 border border-rose-200 dark:border-rose-800/70'
                  }`}
                  title="Accéder au panneau d'administration"
                >
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>Admin</span>
                </button>
                <button
                  onClick={onLogout}
                  className="p-1.5 rounded-lg text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors shrink-0"
                  title="Se déconnecter de la session Administrateur"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="hidden md:flex items-center gap-1.5 shrink-0">
                <button
                  onClick={() => setActiveTab('pro_dashboard')}
                  className={`px-2.5 xl:px-3 py-1.5 xl:py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                    activeTab === 'pro_dashboard'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-950/90 border border-blue-200 dark:border-blue-800/70'
                  }`}
                  title="Accéder au tableau de bord professionnel"
                >
                  <Building className="w-3.5 h-3.5 shrink-0" />
                  <span>Espace Pro</span>
                </button>
                <button
                  onClick={onLogout}
                  className="p-1.5 rounded-lg text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors shrink-0"
                  title="Se déconnecter du compte Entreprise"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Mobile menu trigger */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors shrink-0"
              aria-label="Menu des options"
              title="Menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="lg:hidden py-3 border-t border-slate-200 dark:border-slate-800 space-y-1.5 max-h-[calc(100dvh-4.5rem)] overflow-y-auto">
            {navLinks.map(link => {
              const Icon = link.icon;
              const isActive = activeTab === link.id;
              return (
                <button
                  key={link.id}
                  onClick={() => {
                    setActiveTab(link.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 text-sm font-semibold rounded-lg ${
                    isActive
                      ? 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-400 font-bold'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${isActive ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400 dark:text-slate-500'}`} />
                  {link.label}
                </button>
              );
            })}

            {comparisonCount > 0 && (
              <button
                onClick={() => {
                  setActiveTab('comparator');
                  setMobileMenuOpen(false);
                }}
                className="w-full min-h-[44px] flex items-center justify-between px-3 py-2.5 text-sm font-semibold rounded-lg text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60"
              >
                <div className="flex items-center gap-3">
                  <Scale className="w-4 h-4" />
                  <span>Comparateur d'entreprises</span>
                </div>
                <span className="bg-blue-600 text-white text-xs px-2 py-0.5 rounded-full font-bold">
                  {comparisonCount}
                </span>
              </button>
            )}

            <button
              onClick={() => {
                onOpenRegisterModal();
                setMobileMenuOpen(false);
              }}
              className="w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 text-sm font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 rounded-lg"
            >
              <PlusCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Référencer mon entreprise (+ GPS)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onToggleTheme();
              }}
              className="w-full min-h-[44px] flex items-center justify-between px-3 py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 bg-slate-100/80 dark:bg-slate-800/80 hover:bg-slate-200/80 dark:hover:bg-slate-700 rounded-lg transition-colors"
            >
              <div className="flex items-center gap-3">
                {theme === 'dark' ? (
                  <Sun className="w-4 h-4 text-amber-400" />
                ) : (
                  <Moon className="w-4 h-4 text-slate-600" />
                )}
                <span>{theme === 'dark' ? 'Thème clair' : 'Thème sombre'}</span>
              </div>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                {theme === 'dark' ? 'Activé' : 'Désactivé'}
              </span>
            </button>

            {currentUser.role === 'admin' && (
              <button
                onClick={() => {
                  setActiveTab('admin_dashboard');
                  setMobileMenuOpen(false);
                }}
                className="w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 text-sm font-bold text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 rounded-lg"
              >
                <ShieldCheck className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                <span>Panneau d'Administration</span>
              </button>
            )}

            {currentUser.role !== 'visitor' && (
              <button
                onClick={() => {
                  setActiveTab('pro_dashboard');
                  setMobileMenuOpen(false);
                }}
                className="w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 text-sm font-bold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 rounded-lg"
              >
                <Building className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>Espace Pro Entreprise</span>
              </button>
            )}

            {currentUser.role === 'visitor' ? (
              <button
                onClick={() => {
                  onOpenAuthModal('business_owner');
                  setMobileMenuOpen(false);
                }}
                className="w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 text-sm font-bold text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg"
              >
                <Lock className="w-4 h-4 text-slate-600 dark:text-slate-400" />
                <span>Connexion Espace Pro</span>
              </button>
            ) : (
              <button
                onClick={() => {
                  onLogout();
                  setMobileMenuOpen(false);
                }}
                className="w-full min-h-[44px] flex items-center gap-3 px-3 py-2.5 text-sm font-bold text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-950/90 rounded-lg"
              >
                <LogOut className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                <span>Se déconnecter ({currentUser.name})</span>
              </button>
            )}
          </div>
        )}
      </div>
    </header>
  );
};
