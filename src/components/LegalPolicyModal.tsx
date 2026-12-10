import React, { useState, useEffect } from 'react';
import {
  X,
  ShieldCheck,
  FileText,
  Scale,
  Mail,
  Phone,
  MapPin,
  Lock,
  Building2,
  ClipboardCheck,
  AlertCircle
} from 'lucide-react';

export type LegalModalSection = 'legal' | 'policy';

interface LegalPolicyModalProps {
  isOpen: boolean;
  initialSection?: LegalModalSection;
  onClose: () => void;
}

export const LegalPolicyModal: React.FC<LegalPolicyModalProps> = ({
  isOpen,
  initialSection = 'legal',
  onClose
}) => {
  const [activeSection, setActiveSection] = useState<LegalModalSection>(initialSection);

  useEffect(() => {
    if (isOpen) {
      setActiveSection(initialSection);
    }
  }, [isOpen, initialSection]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-70 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-2.5 md:p-4 overflow-y-auto animate-in fade-in duration-150"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-policy-modal-title"
    >
      <div
        className="relative bg-white dark:bg-slate-900 rounded-2xl w-full max-w-[95vw] md:max-w-3xl max-h-[92dvh] md:max-h-[88vh] my-auto border border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/70 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs shrink-0">
              <Scale className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2
                id="legal-policy-modal-title"
                className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white leading-tight"
              >
                Mentions Légales &amp; Politique de Gestion des Fiches
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                GABON BUSINESS MAP — Cadre juridique, protection des données (APDPVP) et gestion des établissements
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la fenêtre légale"
            className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-700 transition-colors flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Section Switcher Tabs */}
        <div className="px-4 sm:px-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center gap-2 sm:gap-4 overflow-x-auto scrollbar-none shrink-0">
          <button
            type="button"
            onClick={() => setActiveSection('legal')}
            className={`min-h-[44px] py-3 px-1 border-b-2 text-xs sm:text-sm font-bold flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer ${
              activeSection === 'legal'
                ? 'border-emerald-600 dark:border-emerald-400 text-emerald-700 dark:text-emerald-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <FileText className="w-4 h-4 shrink-0" />
            <span>Mentions légales &amp; Confidentialité</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('policy')}
            className={`min-h-[44px] py-3 px-1 border-b-2 text-xs sm:text-sm font-bold flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer ${
              activeSection === 'policy'
                ? 'border-emerald-600 dark:border-emerald-400 text-emerald-700 dark:text-emerald-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <ClipboardCheck className="w-4 h-4 shrink-0" />
            <span>Politique de gestion des fiches</span>
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5 text-xs sm:text-[13px] text-slate-700 dark:text-slate-300 leading-relaxed">
          {activeSection === 'legal' ? (
            <>
              {/* 1. Éditeur & Responsable */}
              <section className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 space-y-2.5">
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  1. Éditeur de la plateforme &amp; Coordonnées de contact
                </h3>
                <p>
                  La plateforme <strong>GABON BUSINESS MAP</strong> est un annuaire numérique et service de cartographie économique dédié au référencement des entreprises, commerces, institutions et services répartis dans les neuf (9) provinces de la République Gabonaise.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-1">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
                      Responsable de publication
                    </span>
                    <p className="font-bold text-slate-900 dark:text-slate-100">
                      Franck Nguema — GABON BUSINESS MAP
                    </p>
                    <p className="flex items-center gap-1.5 text-slate-600 dark:text-slate-400">
                      <MapPin className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>Libreville, Estuaire — République Gabonaise</span>
                    </p>
                  </div>
                  <div className="p-3 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-1.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
                      Contacts directs
                    </span>
                    <a
                      href="mailto:nfranyck@gmail.com"
                      className="flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400 hover:underline break-all"
                    >
                      <Mail className="w-3.5 h-3.5 shrink-0" />
                      <span>nfranyck@gmail.com</span>
                    </a>
                    <a
                      href="mailto:contact@gabonbusinessmap.ga"
                      className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300 hover:underline break-all"
                    >
                      <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span>contact@gabonbusinessmap.ga</span>
                    </a>
                    <a
                      href="tel:+24111760000"
                      className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300 hover:underline"
                    >
                      <Phone className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>+241 11 76 00 00</span>
                    </a>
                  </div>
                </div>
              </section>

              {/* 2. Protection des données personnelles */}
              <section className="space-y-2">
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <Lock className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  2. Confidentialité &amp; Protection des Données (Conformité APDPVP Gabon)
                </h3>
                <p>
                  Conformément à la législation gabonaise relative à la protection des données à caractère personnel et aux orientations de l’<strong>APDPVP</strong> (Autorité pour la Protection des Données Personnelles et de la Vie Privée), GABON BUSINESS MAP s’engage à traiter les données collectées de manière loyale, transparente et sécurisée.
                </p>
                <ul className="list-disc pl-5 space-y-1.5 text-slate-600 dark:text-slate-300">
                  <li>
                    <strong>Données collectées :</strong> informations professionnelles publiques d’entreprises (raison sociale, adresse, coordonnées GPS, téléphone professionnel, horaires), comptes utilisateurs (nom, adresse e-mail) et demandes de revendication ou de correction.
                  </li>
                  <li>
                    <strong>Finalité :</strong> permettre la géolocalisation fiable des services au Gabon, la mise en relation directe entre clients et établissements, ainsi que la gestion sécurisée des fiches par leurs propriétaires légitimes.
                  </li>
                  <li>
                    <strong>Absence de revente :</strong> aucune donnée personnelle n’est vendue, cédée ou louée à des tiers à des fins de prospection non sollicitée.
                  </li>
                  <li>
                    <strong>Vos droits :</strong> vous disposez d’un droit d’accès, de rectification, d’opposition et de suppression de vos données personnelles en écrivant à{' '}
                    <a href="mailto:nfranyck@gmail.com" className="font-bold text-emerald-700 dark:text-emerald-400 hover:underline">
                      nfranyck@gmail.com
                    </a>.
                  </li>
                </ul>
              </section>

              {/* 3. Propriété intellectuelle & Responsabilité */}
              <section className="space-y-2">
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  3. Propriété Intellectuelle, Avis &amp; Responsabilité
                </h3>
                <p>
                  L’architecture logicielle, l’interface, les éléments graphiques et les contenus éditoriaux propres à GABON BUSINESS MAP sont protégés par le droit de la propriété intellectuelle. Les marques, logos et dénominations commerciales affichés sur les fiches demeurent la propriété exclusive de leurs titulaires respectifs.
                </p>
                <p>
                  Les avis publiés par les utilisateurs sont soumis à une modération visant à prévenir tout propos diffamatoire, frauduleux ou contraire à la loi. Malgré le soin apporté à la vérification des coordonnées et positions GPS, chaque établissement est invité à maintenir sa fiche à jour via son Espace Pro ou le formulaire de gestion de fiche.
                </p>
              </section>
            </>
          ) : (
            <>
              {/* Tab 2: Politique de gestion des fiches */}
              <section className="p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800/70 space-y-2">
                <h3 className="text-sm font-extrabold text-emerald-950 dark:text-emerald-200 flex items-center gap-2">
                  <ClipboardCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  Principes de référencement des établissements
                </h3>
                <p className="text-emerald-900/90 dark:text-emerald-200/90">
                  GABON BUSINESS MAP référence des établissements économiques exerçant légalement au Gabon afin d’en faciliter la découverte par les citoyens, partenaires et visiteurs. Tout propriétaire ou représentant légal garde le contrôle sur l’exactitude des informations relatives à son entreprise.
                </p>
              </section>

              <section className="space-y-3">
                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 space-y-1.5">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                    1. Revendiquer une fiche entreprise
                  </h4>
                  <p>
                    Si votre établissement figure déjà sur la carte, vous pouvez soumettre une demande de <strong>revendication</strong> depuis le bouton « Gérer cette fiche ». Après vérification de votre qualité (dirigeant, gérant, responsable communication ou mandataire via NIF, RCCM ou adresse professionnelle), la gestion complète de la fiche est rattachée à votre compte <strong>Espace Pro</strong>.
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 space-y-1.5">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                    2. Signaler et corriger des informations
                  </h4>
                  <p>
                    Numéro de téléphone modifié, déménagement d’agence, marqueur GPS imprécis, horaires actualisés ou changement de secteur : toute demande de <strong>correction</strong> est examinée par notre équipe d’administration et appliquée après contrôle de cohérence.
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 space-y-1.5">
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                    3. Demander la suppression ou la dépublication
                  </h4>
                  <p>
                    En cas de cessation d’activité, de doublon ou d’opposition légitime du titulaire de l’entreprise, vous pouvez demander le <strong>retrait / la dépublication</strong> immédiate de la fiche via l’option « Supprimer » du formulaire de gestion ou par simple contact direct.
                  </p>
                </div>

                <div className="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 space-y-1.5">
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-amber-900 dark:text-amber-300 flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    Délais &amp; Contact de l’équipe de modération
                  </h4>
                  <p className="text-amber-950/90 dark:text-amber-200/90">
                    Les demandes légitimes sont traitées sous <strong>24 à 72 heures ouvrées</strong>. Pour toute urgence, justificatif complémentaire (NIF, RCCM, pièce officielle) ou question, contactez directement l’administrateur de la plateforme :
                  </p>
                  <div className="pt-1 flex flex-wrap items-center gap-x-4 gap-y-1 font-bold text-slate-900 dark:text-slate-100">
                    <a href="mailto:nfranyck@gmail.com" className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 hover:underline">
                      <Mail className="w-3.5 h-3.5" />
                      <span>nfranyck@gmail.com</span>
                    </a>
                    <a href="mailto:contact@gabonbusinessmap.ga" className="inline-flex items-center gap-1.5 hover:underline">
                      <Mail className="w-3.5 h-3.5 text-slate-400" />
                      <span>contact@gabonbusinessmap.ga</span>
                    </a>
                    <a href="tel:+24111760000" className="inline-flex items-center gap-1.5 hover:underline">
                      <Phone className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>+241 11 76 00 00</span>
                    </a>
                  </div>
                </div>
              </section>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 shrink-0">
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            GABON BUSINESS MAP • Libreville, République Gabonaise
          </span>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] sm:min-h-0 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-colors cursor-pointer"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
};
