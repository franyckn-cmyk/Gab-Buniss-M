import React, { useState, useEffect, useRef } from 'react';
import L from 'leaflet';
import { 
  X, 
  MapPin, 
  Phone, 
  Mail, 
  Globe, 
  MessageSquare, 
  Navigation, 
  Clock, 
  CreditCard, 
  CheckCircle2, 
  Star, 
  Heart, 
  Share2, 
  AlertTriangle, 
  Calendar, 
  Building2, 
  ShieldCheck, 
  Send, 
  Check, 
  ExternalLink,
  Facebook,
  Instagram,
  Linkedin,
  ChevronLeft,
  ChevronRight,
  Layers,
  Copy,
  Compass,
  Search,
  FileEdit,
  Trash2,
  Loader2
} from 'lucide-react';
import { Business, Review, BusinessBranch, UserAccount, BusinessClaimRequestType } from '../types';
import { 
  getSectorPinColor, 
  isBusinessOpenNow, 
  formatGabonPhone,
  formatGpsCoordinates,
  getGoogleMapsSearchUrl,
  getGoogleMapsDirUrl,
  copyCoordinatesToClipboard
} from '../utils/geo';
import { PROVINCES } from '../data/gabonData';

interface BusinessDetailsModalProps {
  business: Business;
  onClose: () => void;
  isFavorite: boolean;
  onToggleFavorite: (id: string) => void;
  onAddReview: (businessId: string, review: { authorName: string; authorCity: string; rating: number; comment: string }) => void;
  onReportBusiness: (businessId: string, report: { reason: string; details: string; reporterEmail: string }) => void;
  onRecordAction: (businessId: string, action: 'phone' | 'whatsapp' | 'route') => void;
  reviews: Review[];
  authToken?: string | null;
  currentUser?: UserAccount | null;
  onOpenLegalModal?: (section?: 'legal' | 'policy') => void;
}

export const BusinessDetailsModal: React.FC<BusinessDetailsModalProps> = ({
  business,
  onClose,
  isFavorite,
  onToggleFavorite,
  onAddReview,
  onReportBusiness,
  onRecordAction,
  reviews,
  authToken,
  currentUser,
  onOpenLegalModal
}) => {
  const [activeTab, setActiveTab] = useState<'info' | 'branches' | 'services' | 'reviews' | 'report'>('info');
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedGps, setCopiedGps] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [coverError, setCoverError] = useState(false);
  const [logoError, setLogoError] = useState(false);

  useEffect(() => {
    setCoverError(false);
    setLogoError(false);
  }, [business.coverImage, business.logo]);

  // Branches Tab state
  const [selectedBranchProvince, setSelectedBranchProvince] = useState<string>('all');
  const [branchSearch, setBranchSearch] = useState<string>('');
  const branchesMapRef = useRef<HTMLDivElement>(null);
  const branchesMapInstance = useRef<L.Map | null>(null);
  const branchMarkersRef = useRef<Record<string, L.Marker>>({});

  // Review Form state
  const [authorName, setAuthorName] = useState('');
  const [authorCity, setAuthorCity] = useState(business.location.city || 'Libreville');
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewSuccess, setReviewSuccess] = useState(false);

  // Report Form state
  const [reportReason, setReportReason] = useState('wrong_address');
  const [reportDetails, setReportDetails] = useState('');
  const [reporterEmail, setReporterEmail] = useState('');
  const [reportSubmitted, setReportSubmitted] = useState(false);

  // Claim / Correction / Removal Modal state
  const isLoggedUser = Boolean(currentUser && currentUser.id && currentUser.id !== 'usr-guest');
  const [isClaimModalOpen, setIsClaimModalOpen] = useState(false);
  const [claimRequestType, setClaimRequestType] = useState<BusinessClaimRequestType>('claim');
  const [claimRequesterName, setClaimRequesterName] = useState(isLoggedUser ? (currentUser?.name || '') : '');
  const [claimRequesterRole, setClaimRequesterRole] = useState('');
  const [claimPhone, setClaimPhone] = useState('');
  const [claimEmail, setClaimEmail] = useState(isLoggedUser ? (currentUser?.email || '') : '');
  const [claimDetails, setClaimDetails] = useState('');
  const [claimSubmitting, setClaimSubmitting] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [claimSuccess, setClaimSuccess] = useState(false);

  const openClaimModal = (defaultType: BusinessClaimRequestType = 'claim') => {
    setClaimRequestType(defaultType);
    setClaimError(null);
    setClaimSuccess(false);
    if (isLoggedUser) {
      if (!claimRequesterName && currentUser?.name) setClaimRequesterName(currentUser.name);
      if (!claimEmail && currentUser?.email) setClaimEmail(currentUser.email);
    }
    setIsClaimModalOpen(true);
  };

  const handleSubmitClaimRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (claimSubmitting) return;
    setClaimError(null);

    try {
      setClaimSubmitting(true);
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authToken) {
        headers['Authorization'] = `Bearer ${authToken}`;
      }

      const res = await fetch(`/api/businesses/${encodeURIComponent(business.id)}/claim-request`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          request_type: claimRequestType,
          requester_name: claimRequesterName.trim(),
          requester_role: claimRequesterRole.trim(),
          contact_phone: claimPhone.trim(),
          contact_email: claimEmail.trim(),
          details: claimDetails.trim()
        })
      });

      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setClaimError(payload.error || 'Impossible d’enregistrer votre demande pour le moment.');
        return;
      }

      setClaimSuccess(true);
      setClaimRequesterRole('');
      setClaimDetails('');
    } catch {
      setClaimError('Erreur réseau lors de l’envoi de votre demande. Veuillez réessayer.');
    } finally {
      setClaimSubmitting(false);
    }
  };

  // Mini Map ref
  const miniMapRef = useRef<HTMLDivElement>(null);
  const miniMapInstance = useRef<L.Map | null>(null);

  const openStatus = isBusinessOpenNow(business.details.openingHours);
  const pinColor = getSectorPinColor(business.category);
  const formattedGps = formatGpsCoordinates(business.location.coordinates.lat, business.location.coordinates.lng);

  // Filter reviews for this business
  const businessReviews = reviews.filter(r => r.businessId === business.id);

  // Branches list
  const branches = business.branches || [];
  const filteredBranches = branches.filter(br => {
    if (selectedBranchProvince !== 'all' && br.location.provinceCode !== selectedBranchProvince) return false;
    if (branchSearch.trim()) {
      const q = branchSearch.toLowerCase();
      const matchName = br.name.toLowerCase().includes(q);
      const matchCity = br.location.city.toLowerCase().includes(q);
      const matchDistrict = br.location.district.toLowerCase().includes(q);
      const matchAddress = br.location.address.toLowerCase().includes(q);
      if (!matchName && !matchCity && !matchDistrict && !matchAddress) return false;
    }
    return true;
  });

  const handleCopyGpsCoords = async (lat: number, lng: number) => {
    const ok = await copyCoordinatesToClipboard(lat, lng);
    if (ok) {
      setCopiedGps(true);
      setTimeout(() => setCopiedGps(false), 2500);
    }
  };

  // Initialize Multi-Branches Map when activeTab is 'branches'
  useEffect(() => {
    if (activeTab !== 'branches') return;
    if (!branchesMapRef.current) return;

    if (branchesMapInstance.current) {
      branchesMapInstance.current.remove();
      branchesMapInstance.current = null;
    }

    if (branches.length === 0) return;

    // Calculate center or bounds
    const lats = branches.map(b => b.location.coordinates.lat);
    const lngs = branches.map(b => b.location.coordinates.lng);
    const minLat = Math.min(...lats);
    const maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs);
    const maxLng = Math.max(...lngs);

    const map = L.map(branchesMapRef.current, {
      zoomControl: true
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap'
    }).addTo(map);

    const markers: Record<string, L.Marker> = {};

    branches.forEach(br => {
      const isMain = br.isMainBranch;
      const branchIcon = L.divIcon({
        className: 'branch-marker-pin',
        html: `
          <div style="position: relative; width: 34px; height: 40px; display: flex; align-items: center; justify-content: center;">
            <svg viewBox="0 0 36 42" width="34" height="40" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M18 0C8.05887 0 0 8.05887 0 18C0 27.5 18 42 18 42C18 42 36 27.5 36 18C36 8.05887 27.9411 0 18 0Z" fill="${isMain ? '#009e60' : '#1e293b'}"/>
              <circle cx="18" cy="16" r="9" fill="white"/>
              <circle cx="18" cy="16" r="5" fill="${isMain ? '#009e60' : '#0284c7'}"/>
            </svg>
            <div style="position: absolute; top: -3px; right: -3px; background: ${isMain ? '#f59e0b' : '#3b82f6'}; border-radius: 50%; width: 14px; height: 14px; border: 2px solid white; display: flex; align-items: center; justify-content: center; color: white; font-size: 8px; font-weight: 800;">
              ${isMain ? '★' : 'AG'}
            </div>
          </div>
        `,
        iconSize: [34, 40],
        iconAnchor: [17, 40],
        popupAnchor: [0, -38]
      });

      const marker = L.marker([br.location.coordinates.lat, br.location.coordinates.lng], { icon: branchIcon }).addTo(map);

      const popupHtml = `
        <div class="gbm-popup-surface" style="font-family: 'Plus Jakarta Sans', system-ui, sans-serif; padding: 6px; width: 230px;">
          <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px;">
            <span style="font-size: 10px; font-weight: 800; color: ${isMain ? '#10b981' : '#38bdf8'}; text-transform: uppercase;">
              ${isMain ? '★ Siège / Agence Principale' : 'Agence locale'}
            </span>
            <span style="font-size: 9px; font-weight: 700; background: ${br.gpsPrecision === 'exact' ? '#059669' : '#d97706'}; color: white; padding: 1px 5px; border-radius: 4px;">
              ${br.gpsPrecision === 'exact' ? 'GPS Exact' : 'GPS Approx'}
            </span>
          </div>
          <h5 class="gbm-popup-title" style="margin: 0 0 4px 0; font-size: 13px; font-weight: 800;">${br.name}</h5>
          <p class="gbm-popup-muted" style="margin: 0 0 6px 0; font-size: 11px;">📍 ${br.location.address}, <strong>${br.location.city}</strong></p>
          <p style="margin: 0 0 8px 0; font-size: 11px; color: #38bdf8; font-weight: 600;">📞 ${br.contact.phone}</p>
          <a href="${getGoogleMapsDirUrl(br.location.coordinates.lat, br.location.coordinates.lng)}" target="_blank" rel="noreferrer" style="display: block; background: #009e60; color: white; text-align: center; font-size: 11px; font-weight: 700; padding: 5px 8px; border-radius: 6px; text-decoration: none;">
            Itinéraire Google Maps
          </a>
        </div>
      `;

      marker.bindPopup(popupHtml);
      markers[br.id] = marker;
    });

    branchMarkersRef.current = markers;

    if (branches.length === 1) {
      map.setView([branches[0].location.coordinates.lat, branches[0].location.coordinates.lng], 13);
    } else {
      map.fitBounds([
        [minLat - 0.05, minLng - 0.05],
        [maxLat + 0.05, maxLng + 0.05]
      ], { padding: [30, 30] });
    }

    branchesMapInstance.current = map;

    return () => {
      map.remove();
      branchesMapInstance.current = null;
    };
  }, [activeTab, business]);

  const handleZoomToBranch = (branch: BusinessBranch) => {
    if (branchesMapInstance.current) {
      branchesMapInstance.current.flyTo(
        [branch.location.coordinates.lat, branch.location.coordinates.lng],
        15,
        { duration: 1 }
      );
      const marker = branchMarkersRef.current[branch.id];
      if (marker) {
        setTimeout(() => marker.openPopup(), 1100);
      }
    }
  };

  // Initialize mini-map
  useEffect(() => {
    if (!miniMapRef.current) return;
    if (miniMapInstance.current) {
      miniMapInstance.current.remove();
    }

    const { lat, lng } = business.location.coordinates;
    const map = L.map(miniMapRef.current, {
      center: [lat, lng],
      zoom: 14,
      zoomControl: false,
      attributionControl: false
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19
    }).addTo(map);

    const customIcon = L.divIcon({
      className: 'mini-map-pin',
      html: `
        <div style="position: relative; width: 32px; height: 38px;">
          <svg viewBox="0 0 36 42" width="32" height="38" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M18 0C8.05887 0 0 8.05887 0 18C0 27.5 18 42 18 42C18 42 36 27.5 36 18C36 8.05887 27.9411 0 18 0Z" fill="${pinColor}"/>
            <circle cx="18" cy="16" r="8" fill="white"/>
            <circle cx="18" cy="16" r="4.5" fill="${pinColor}"/>
          </svg>
        </div>
      `,
      iconSize: [32, 38],
      iconAnchor: [16, 38]
    });

    L.marker([lat, lng], { icon: customIcon }).addTo(map);
    miniMapInstance.current = map;

    return () => {
      map.remove();
      miniMapInstance.current = null;
    };
  }, [business, pinColor]);

  const handleShare = () => {
    const url = window.location.href;
    navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const handleReviewSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!authorName.trim() || !comment.trim()) return;

    setSubmittingReview(true);
    onAddReview(business.id, {
      authorName,
      authorCity,
      rating,
      comment
    });

    setSubmittingReview(false);
    setReviewSuccess(true);
    setComment('');
    setTimeout(() => setReviewSuccess(false), 4000);
  };

  const handleReportSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onReportBusiness(business.id, {
      reason: reportReason,
      details: reportDetails,
      reporterEmail
    });
    setReportSubmitted(true);
    setTimeout(() => {
      setReportSubmitted(false);
      setActiveTab('info');
    }, 3000);
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 dark:bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-2.5 md:p-4">
      <div 
        className="relative bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 w-full max-w-[95vw] md:max-w-4xl max-h-[92dvh] md:max-h-[90vh] my-auto flex flex-col overflow-y-auto md:overflow-hidden animate-in fade-in zoom-in-95 duration-200"
        onClick={e => e.stopPropagation()}
      >
        {/* Modal Header Cover */}
        <div className="relative h-44 sm:h-52 md:h-64 w-full bg-gradient-to-br from-slate-800 via-slate-900 to-emerald-950 shrink-0">
          {business.coverImage && business.coverImage.trim() && !coverError ? (
            <img
              src={business.coverImage}
              alt={business.name}
              className="w-full h-full object-cover"
              onError={() => setCoverError(true)}
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-white/20">
              <Building2 className="w-16 h-16" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-900/40 to-transparent"></div>

          {/* Close & Action Buttons */}
          <div className="absolute top-3 right-3 sm:top-4 sm:right-4 flex items-center gap-1.5 sm:gap-2">
            <button
              onClick={() => {
                const shareText = encodeURIComponent(`Découvrez ${business.name} sur Gabon Business Map : ${window.location.href}`);
                window.open(`https://wa.me/?text=${shareText}`, '_blank');
              }}
              className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 p-2.5 rounded-full bg-green-600/90 hover:bg-green-600 text-white backdrop-blur-md transition-colors flex items-center justify-center"
              title="Partager sur WhatsApp"
            >
              <MessageSquare className="w-4 h-4" />
            </button>

            <button
              onClick={handleShare}
              className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 p-2.5 rounded-full bg-slate-900/70 hover:bg-slate-900 text-white backdrop-blur-md transition-colors flex items-center justify-center"
              title="Copier le lien de la fiche"
            >
              {copiedLink ? <Check className="w-4 h-4 text-emerald-400" /> : <Share2 className="w-4 h-4" />}
            </button>

            <button
              onClick={() => onToggleFavorite(business.id)}
              className={`min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 p-2.5 rounded-full backdrop-blur-md transition-colors flex items-center justify-center ${
                isFavorite ? 'bg-rose-600 text-white' : 'bg-slate-900/70 hover:bg-slate-900 text-white'
              }`}
              title={isFavorite ? "Retirer des favoris" : "Ajouter aux favoris"}
            >
              <Heart className={`w-4 h-4 ${isFavorite ? 'fill-current' : ''}`} />
            </button>

            <button
              onClick={onClose}
              aria-label="Fermer"
              className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 p-2.5 rounded-full bg-slate-900/70 hover:bg-slate-900 text-white backdrop-blur-md transition-colors flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Business Core Info over Cover Bottom */}
          <div className="absolute bottom-3 left-3 right-3 sm:bottom-4 sm:left-4 sm:right-4 flex items-end gap-3 sm:gap-4">
            {business.logo && business.logo.trim() && !logoError ? (
              <img
                src={business.logo}
                alt=""
                className="w-14 h-14 sm:w-20 sm:h-20 rounded-2xl object-cover bg-white p-1 border-2 border-white shadow-xl shrink-0"
                onError={() => setLogoError(true)}
              />
            ) : (
              <div className="w-14 h-14 sm:w-20 sm:h-20 rounded-2xl bg-emerald-600 text-white font-black text-lg sm:text-xl flex items-center justify-center border-2 border-white shadow-xl shrink-0">
                {(business.name || 'G').slice(0, 2).toUpperCase()}
              </div>
            )}

            <div className="text-white flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-1">
                <span 
                  className="text-xs font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-black/40 backdrop-blur-md"
                  style={{ color: pinColor }}
                >
                  {business.subCategory || business.category}
                </span>

                {business.status === 'verified' && (
                  <span className="inline-flex items-center gap-1 bg-emerald-600 text-white text-xs font-bold px-2 py-0.5 rounded shadow-xs">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Entreprise Vérifiée
                  </span>
                )}
              </div>

              <h2 className="text-xl sm:text-2xl font-black tracking-tight text-white truncate drop-shadow-md">
                {business.name}
              </h2>

              <p className="text-xs sm:text-sm text-slate-200 flex items-center gap-1.5 mt-0.5 truncate">
                <MapPin className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span>
                  {business.location.district ? `${business.location.district}, ` : ''}
                  {business.location.city} ({business.location.province})
                </span>
              </p>
            </div>
          </div>
        </div>

        {/* Quick Contact Action Strip */}
        <div className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 p-3 sm:px-6 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold shrink-0">
          <div className="flex items-center gap-2 flex-wrap">
            {/* Direct Phone Call */}
            <a
              href={`tel:${business.contact.phone}`}
              onClick={() => onRecordAction(business.id, 'phone')}
              className="min-h-[44px] sm:min-h-0 flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors shadow-2xs"
            >
              <Phone className="w-3.5 h-3.5" />
              <span>{formatGabonPhone(business.contact.phone)}</span>
            </a>

            {/* Direct WhatsApp */}
            <a
              href={`https://wa.me/${(business.contact.whatsapp || business.contact.phone).replace(/[^0-9]/g, '')}?text=${encodeURIComponent(`Bonjour ${business.name}, je vous contacte via Gabon Business Map.`)}`}
              target="_blank"
              rel="noreferrer"
              onClick={() => onRecordAction(business.id, 'whatsapp')}
              className="min-h-[44px] sm:min-h-0 flex items-center gap-1.5 px-3 py-1.5 bg-green-500 hover:bg-green-600 text-white rounded-lg transition-colors shadow-2xs"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>WhatsApp Direct</span>
            </a>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Itinerary */}
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${business.location.coordinates.lat},${business.location.coordinates.lng}`}
              target="_blank"
              rel="noreferrer"
              onClick={() => onRecordAction(business.id, 'route')}
              className="min-h-[44px] sm:min-h-0 flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg transition-colors shadow-2xs"
            >
              <Navigation className="w-3.5 h-3.5" />
              <span>Itinéraire GPS</span>
            </a>

            {business.contact.website && (
              <a
                href={business.contact.website}
                target="_blank"
                rel="noreferrer"
                className="min-h-[44px] sm:min-h-0 flex items-center gap-1.5 px-2.5 py-1.5 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-lg transition-colors"
              >
                <Globe className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                <span className="hidden sm:inline">Site Web</span>
              </a>
            )}
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="sticky top-0 z-20 md:static border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm flex items-center shrink-0">
          <div className="flex-1 min-w-0 px-4 sm:px-6 flex items-center space-x-4 sm:space-x-6 text-xs sm:text-sm font-bold overflow-x-auto scrollbar-none">
          <button
            onClick={() => setActiveTab('info')}
            className={`min-h-[44px] py-3 border-b-2 transition-all flex items-center gap-2 whitespace-nowrap shrink-0 ${
              activeTab === 'info'
                ? 'border-emerald-600 dark:border-emerald-400 text-emerald-700 dark:text-emerald-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <span>Présentation & Horaires</span>
          </button>

          {/* Tab: Nos Agences au Gabon (if branches exist) */}
          <button
            onClick={() => setActiveTab('branches')}
            className={`min-h-[44px] py-3 border-b-2 transition-all flex items-center gap-2 whitespace-nowrap shrink-0 ${
              activeTab === 'branches'
                ? 'border-emerald-600 dark:border-emerald-400 text-emerald-700 dark:text-emerald-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>Nos agences au Gabon</span>
            {branches.length > 0 && (
              <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                activeTab === 'branches' ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
              }`}>
                {branches.length}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('services')}
            className={`min-h-[44px] py-3 border-b-2 transition-all flex items-center gap-2 whitespace-nowrap shrink-0 ${
              activeTab === 'services'
                ? 'border-emerald-600 dark:border-emerald-400 text-emerald-700 dark:text-emerald-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <span>Services & Paiements</span>
          </button>

          <button
            onClick={() => setActiveTab('reviews')}
            className={`min-h-[44px] py-3 border-b-2 transition-all flex items-center gap-2 whitespace-nowrap shrink-0 ${
              activeTab === 'reviews'
                ? 'border-emerald-600 dark:border-emerald-400 text-emerald-700 dark:text-emerald-400'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <span>Avis Clients ({businessReviews.length})</span>
            <span className="bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 text-xs px-1.5 py-0.5 rounded font-extrabold">
              ★ {business.rating}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('report')}
            className={`min-h-[44px] py-3 border-b-2 transition-all flex items-center gap-1.5 ml-auto text-xs font-semibold whitespace-nowrap shrink-0 ${
              activeTab === 'report'
                ? 'border-rose-500 text-rose-600 dark:text-rose-400'
                : 'border-transparent text-slate-400 dark:text-slate-500 hover:text-rose-500 dark:hover:text-rose-400'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>Signaler une erreur</span>
          </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la fiche"
            className="md:hidden min-h-[44px] min-w-[44px] flex items-center justify-center border-l border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Scrollable Body */}
        <div className="md:flex-1 md:overflow-y-auto p-4 sm:p-6 space-y-6">
          
          {/* TAB 1: INFO & HORAIRES */}
          {activeTab === 'info' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              
              {/* Left Column: Description & Gallery */}
              <div className="md:col-span-2 space-y-6">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider mb-2">
                    À propos de l'établissement
                  </h3>
                  <p className="text-slate-700 dark:text-slate-300 text-sm leading-relaxed whitespace-pre-line">
                    {business.description}
                  </p>
                </div>

                {/* Key Legal / Administrative Info */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-3.5 bg-slate-50 dark:bg-slate-800/70 rounded-xl border border-slate-200/80 dark:border-slate-700 text-xs">
                  <div>
                    <span className="text-slate-400 dark:text-slate-500 block font-medium">Raison sociale</span>
                    <span className="font-bold text-slate-800 dark:text-slate-100 truncate block">
                      {business.legalName || business.name}
                    </span>
                  </div>

                  {business.creationYear && (
                    <div>
                      <span className="text-slate-400 dark:text-slate-500 block font-medium">Année de création</span>
                      <span className="font-bold text-slate-800 dark:text-slate-100">{business.creationYear}</span>
                    </div>
                  )}

                  {business.nif && (
                    <div>
                      <span className="text-slate-400 dark:text-slate-500 block font-medium">NIF (Gabon)</span>
                      <span className="font-mono font-bold text-slate-800 dark:text-slate-100">{business.nif}</span>
                    </div>
                  )}

                  <div>
                    <span className="text-slate-400 dark:text-slate-500 block font-medium">Statut de vérification</span>
                    <span className="font-bold text-emerald-700 dark:text-emerald-400">Certifié conforme</span>
                  </div>

                  <div>
                    <span className="text-slate-400 dark:text-slate-500 block font-medium">Province</span>
                    <span className="font-bold text-slate-800 dark:text-slate-100">{business.location.province}</span>
                  </div>

                  <div>
                    <span className="text-slate-400 dark:text-slate-500 block font-medium">Ville & Quartier</span>
                    <span className="font-bold text-slate-800 dark:text-slate-100">{business.location.city}</span>
                  </div>
                </div>

                {/* Photos Gallery */}
                {business.images && business.images.filter(Boolean).length > 0 && (
                  <div>
                    <div className="flex items-center justify-between mb-2.5">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider">
                        Galerie photos ({business.images.filter(Boolean).length})
                      </h3>
                      <span className="text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold cursor-pointer">
                        Cliquez pour agrandir
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {business.images.filter(Boolean).map((img, i) => (
                        <div
                          key={i}
                          onClick={() => setLightboxIndex(i)}
                          className="relative h-28 w-full rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 cursor-pointer group hover:border-emerald-500 shadow-2xs transition-all bg-slate-100 dark:bg-slate-800"
                        >
                          <img
                            src={img}
                            alt=""
                            className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                          <div className="absolute inset-0 bg-slate-900/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-bold">
                            Agrandir
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Right Column: Mini Map & Opening Hours */}
              <div className="space-y-6">
                
                {/* Location Card with Leaflet Mini-map */}
                <div className="bg-slate-50 dark:bg-slate-800/70 p-4 rounded-xl border border-slate-200/80 dark:border-slate-700 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider flex items-center gap-1.5">
                      <Compass className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      Localisation & GPS
                    </h4>
                    {business.gpsPrecision === 'exact' ? (
                      <span className="text-[10px] font-bold text-emerald-800 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-950/60 px-2 py-0.5 rounded border border-emerald-200 dark:border-emerald-800/70 flex items-center gap-1">
                        <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                        GPS Exact Vérifié
                      </span>
                    ) : (
                      <span className="text-[10px] font-bold text-amber-800 dark:text-amber-300 bg-amber-100 dark:bg-amber-950/50 px-2 py-0.5 rounded border border-amber-200 dark:border-amber-800/60 flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                        Position Approximative
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    📍 <strong className="text-slate-800 dark:text-slate-200">{business.location.district ? `${business.location.district}, ` : ''}</strong>
                    {business.location.address}, {business.location.city} ({business.location.province})
                  </p>

                  <div 
                    ref={miniMapRef} 
                    className="w-full h-36 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 z-0"
                  />

                  {/* Coordinates Info & 1-click Copy */}
                  <div className="bg-white dark:bg-slate-900 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-mono flex items-center justify-between">
                    <div>
                      <div className="text-slate-800 dark:text-slate-100 font-bold">{formattedGps.decimal}</div>
                      <div className="text-slate-500 dark:text-slate-400 text-[10px]">{formattedGps.dms}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopyGpsCoords(business.location.coordinates.lat, business.location.coordinates.lng)}
                      className={`px-2.5 py-1 text-xs font-bold rounded-md flex items-center gap-1 transition-colors ${
                        copiedGps ? 'bg-emerald-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                      title="Copier les coordonnées GPS"
                    >
                      {copiedGps ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedGps ? 'Copié !' : 'Copier'}</span>
                    </button>
                  </div>

                  {/* Google Maps Actions */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <a
                      href={getGoogleMapsDirUrl(business.location.coordinates.lat, business.location.coordinates.lng)}
                      target="_blank"
                      rel="noreferrer"
                      className="min-h-[44px] sm:min-h-0 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 transition-colors shadow-2xs"
                    >
                      <Navigation className="w-3.5 h-3.5" />
                      <span>Guidage GPS</span>
                    </a>
                    <a
                      href={getGoogleMapsSearchUrl(business.location.coordinates.lat, business.location.coordinates.lng)}
                      target="_blank"
                      rel="noreferrer"
                      className="min-h-[44px] sm:min-h-0 py-2 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                      <span>Google Maps</span>
                    </a>
                  </div>

                  {/* Multi-Branch Quick Link Banner */}
                  {branches.length > 0 && (
                    <div className="p-3 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 rounded-lg text-xs space-y-1.5">
                      <div className="flex items-center gap-1.5 font-bold text-blue-900 dark:text-blue-200">
                        <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                        <span>Réseau de {branches.length} agences au Gabon</span>
                      </div>
                      <p className="text-[11px] text-blue-700 dark:text-blue-300">
                        Cette entreprise est implantée dans plusieurs villes et provinces gabonaises.
                      </p>
                      <button
                        type="button"
                        onClick={() => setActiveTab('branches')}
                        className="w-full py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-[11px] rounded-md transition-colors"
                      >
                        Consulter toutes les agences →
                      </button>
                    </div>
                  )}
                </div>

                {/* Opening Hours */}
                <div className="bg-slate-50 dark:bg-slate-800/70 p-4 rounded-xl border border-slate-200/80 dark:border-slate-700">
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider flex items-center gap-1.5">
                      <Clock className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      Horaires d'ouverture
                    </h4>
                    <span className={`text-[11px] font-bold px-2 py-0.5 rounded ${
                      openStatus.isOpen ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300' : 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300'
                    }`}>
                      {openStatus.statusText}
                    </span>
                  </div>

                  <div className="divide-y divide-slate-200/60 dark:divide-slate-700 text-xs">
                    {Object.entries(business.details.openingHours).map(([days, hours]) => (
                      <div key={days} className="py-2 flex items-center justify-between">
                        <span className="text-slate-600 dark:text-slate-400 font-medium">{days}</span>
                        <span className="font-bold text-slate-900 dark:text-slate-100">{hours}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Social Networks Links */}
                {(business.contact.facebook || business.contact.instagram || business.contact.linkedin) && (
                  <div className="bg-slate-50 dark:bg-slate-800/70 p-4 rounded-xl border border-slate-200/80 dark:border-slate-700">
                    <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider mb-2">
                      Réseaux officiels
                    </h4>
                    <div className="flex items-center gap-2">
                      {business.contact.facebook && (
                        <a
                          href={business.contact.facebook}
                          target="_blank"
                          rel="noreferrer"
                          className="p-2 bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-950/90 rounded-lg transition-colors"
                        >
                          <Facebook className="w-4 h-4" />
                        </a>
                      )}
                      {business.contact.instagram && (
                        <a
                          href={business.contact.instagram}
                          target="_blank"
                          rel="noreferrer"
                          className="p-2 bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-950/90 rounded-lg transition-colors"
                        >
                          <Instagram className="w-4 h-4" />
                        </a>
                      )}
                      {business.contact.linkedin && (
                        <a
                          href={business.contact.linkedin}
                          target="_blank"
                          rel="noreferrer"
                          className="p-2 bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 hover:bg-sky-100 dark:hover:bg-sky-950/90 rounded-lg transition-colors"
                        >
                          <Linkedin className="w-4 h-4" />
                        </a>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB: NOS AGENCES AU GABON */}
          {activeTab === 'branches' && (
            <div className="space-y-6 animate-in fade-in duration-200">
              {/* Header & Overview Stats */}
              <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-emerald-950 p-5 rounded-2xl text-white shadow-md">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-3">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400 bg-white/10 px-2 py-0.5 rounded">
                      Réseau National Multi-Agences
                    </span>
                    <h3 className="text-lg sm:text-xl font-black mt-1">
                      Agences & Points de Présence de {business.name}
                    </h3>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs bg-white/15 px-3 py-1 rounded-xl font-bold">
                      🏢 {branches.length} Agences
                    </span>
                    <span className="text-xs bg-white/15 px-3 py-1 rounded-xl font-bold">
                      📍 {new Set(branches.map(b => b.location.city)).size} Villes
                    </span>
                    <span className="text-xs bg-emerald-500/25 text-emerald-300 px-3 py-1 rounded-xl font-bold border border-emerald-500/30">
                      🌍 {new Set(branches.map(b => b.location.province)).size} Provinces
                    </span>
                  </div>
                </div>
                <p className="text-xs text-slate-300 max-w-3xl leading-relaxed">
                  Chaque agence dispose de son emplacement géographique réel et précis, de ses coordonnées de contact propres et de ses horaires spécifiques.
                </p>
              </div>

              {branches.length === 0 ? (
                <div className="p-8 text-center bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-2xl space-y-3">
                  <Layers className="w-10 h-10 text-slate-400 dark:text-slate-500 mx-auto" />
                  <h4 className="font-bold text-slate-800 dark:text-slate-100">Aucune agence secondaire enregistrée</h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                    Cette entreprise n'a pas encore configuré d'agences multiples. Son point de contact principal est situé à {business.location.city}.
                  </p>
                </div>
              ) : (
                <>
                  {/* Interactive Multi-Agency Leaflet Map */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200">
                      <span className="flex items-center gap-1.5">
                        <Compass className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        Carte interactive de l'ensemble des agences au Gabon
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 font-normal">
                        Cliquez sur un marqueur ou sur « Voir sur la carte » d'une agence
                      </span>
                    </div>

                    <div 
                      ref={branchesMapRef} 
                      className="w-full h-72 sm:h-80 rounded-2xl border border-slate-300 dark:border-slate-700 overflow-hidden shadow-inner z-0"
                    />

                    <div className="flex items-center gap-4 text-[11px] font-semibold text-slate-500 dark:text-slate-400 pt-1">
                      <span className="flex items-center gap-1.5">
                        <span className="w-3 h-3 rounded-full bg-emerald-600" />
                        Siège / Agence Principale
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="w-3 h-3 rounded-full bg-slate-800 dark:bg-slate-500" />
                        Agences régionales
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" />
                        GPS Exact Vérifié
                      </span>
                    </div>
                  </div>

                  {/* Filter & Search Bar */}
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2">
                    <div className="relative flex-1 sm:max-w-sm">
                      <Search className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={branchSearch}
                        onChange={e => setBranchSearch(e.target.value)}
                        placeholder="Rechercher une agence, ville, quartier..."
                        className="w-full min-h-[44px] sm:min-h-0 pl-9 pr-3 py-2 text-base md:text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-xl focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
                      />
                    </div>

                    <div className="flex items-center gap-2 overflow-x-auto scrollbar-none pb-1 sm:pb-0">
                      <button
                        onClick={() => setSelectedBranchProvince('all')}
                        className={`min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap ${
                          selectedBranchProvince === 'all'
                            ? 'bg-slate-900 dark:bg-emerald-600 text-white'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                        }`}
                      >
                        Toutes les provinces ({branches.length})
                      </button>

                      {Array.from(new Set(branches.map(b => b.location.provinceCode))).map(provCode => {
                        const prov = PROVINCES.find(p => p.id === provCode);
                        const count = branches.filter(b => b.location.provinceCode === provCode).length;
                        return (
                          <button
                            key={provCode}
                            onClick={() => setSelectedBranchProvince(provCode)}
                            className={`min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs font-bold rounded-lg transition-colors whitespace-nowrap flex items-center gap-1 ${
                              selectedBranchProvince === provCode
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                            }`}
                          >
                            <span>{prov ? prov.name : provCode}</span>
                            <span className="text-[10px] bg-black/20 px-1.5 py-0.2 rounded-full">
                              {count}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Agency Cards Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {filteredBranches.map(br => {
                      const branchOpen = isBusinessOpenNow(br.openingHours);
                      const gpsFmt = formatGpsCoordinates(br.location.coordinates.lat, br.location.coordinates.lng);

                      return (
                        <div 
                          key={br.id}
                          className={`p-4 rounded-2xl border transition-all space-y-3 bg-white dark:bg-slate-800/60 ${
                            br.isMainBranch
                              ? 'border-emerald-300 dark:border-emerald-700 ring-1 ring-emerald-200 dark:ring-emerald-800/60 shadow-sm'
                              : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 hover:shadow-xs'
                          }`}
                        >
                          {/* Card Header */}
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-1.5 flex-wrap mb-1">
                                {br.isMainBranch && (
                                  <span className="text-[10px] font-black uppercase tracking-wider bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 px-2 py-0.5 rounded border border-emerald-200 dark:border-emerald-800">
                                    ★ Siège / Agence Principale
                                  </span>
                                )}
                                <span className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                                  br.status === 'open' ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300' : 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300'
                                }`}>
                                  {br.status === 'open' ? 'En activité' : 'Fermée temporairement'}
                                </span>
                                {br.code && (
                                  <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900 px-1.5 py-0.5 rounded border border-slate-200 dark:border-slate-700">
                                    {br.code}
                                  </span>
                                )}
                              </div>
                              <h4 className="font-extrabold text-slate-900 dark:text-slate-100 text-sm">
                                {br.name}
                              </h4>
                            </div>

                            {/* GPS Status Badge */}
                            {br.gpsPrecision === 'exact' ? (
                              <span className="text-[10px] font-bold text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/70 px-2 py-0.5 rounded flex items-center gap-1 shrink-0" title="Coordonnées réelles du bâtiment physique">
                                <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                                GPS Exact
                              </span>
                            ) : (
                              <span className="text-[10px] font-bold text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/60 px-2 py-0.5 rounded flex items-center gap-1 shrink-0" title="Position approximative de la zone">
                                <AlertTriangle className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                                GPS Approx
                              </span>
                            )}
                          </div>

                          {/* Address & District */}
                          <div className="text-xs text-slate-600 dark:text-slate-400 space-y-1">
                            <p className="flex items-start gap-1.5">
                              <MapPin className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0 mt-0.5" />
                              <span>
                                {br.location.district ? <strong className="text-slate-800 dark:text-slate-200">{br.location.district}, </strong> : ''}
                                {br.location.address} — <strong className="text-slate-800 dark:text-slate-200">{br.location.city}</strong> ({br.location.province})
                              </span>
                            </p>
                          </div>

                          {/* Contacts & Live Status */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs pt-1 border-t border-slate-100 dark:border-slate-700/70">
                            <div>
                              <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">Téléphone direct</span>
                              <a href={`tel:${br.contact.phone}`} className="font-bold text-slate-800 dark:text-slate-200 hover:text-emerald-700 dark:hover:text-emerald-400 flex items-center gap-1 mt-0.5">
                                <Phone className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                                {formatGabonPhone(br.contact.phone)}
                              </a>
                            </div>

                            <div>
                              <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider block">Statut d'ouverture</span>
                              <span className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300 mt-0.5">
                                <span className={`w-2 h-2 rounded-full ${branchOpen.isOpen ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                                {branchOpen.statusText}
                              </span>
                            </div>
                          </div>

                          {/* Coordinates Preview */}
                          <div className="p-2 bg-slate-50 dark:bg-slate-900 rounded-lg text-[10px] font-mono text-slate-600 dark:text-slate-300 flex items-center justify-between border border-slate-200/70 dark:border-slate-700">
                            <span>GPS: {gpsFmt.decimal}</span>
                            <button
                              type="button"
                              onClick={() => handleCopyGpsCoords(br.location.coordinates.lat, br.location.coordinates.lng)}
                              className="text-emerald-700 dark:text-emerald-400 hover:text-emerald-900 dark:hover:text-emerald-300 font-bold flex items-center gap-1"
                            >
                              <Copy className="w-3 h-3" />
                              <span>Copier</span>
                            </button>
                          </div>

                          {/* Action Buttons */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => handleZoomToBranch(br)}
                              className="min-h-[44px] sm:min-h-0 py-1.5 px-3 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 transition-colors border border-slate-200/70 dark:border-slate-700"
                            >
                              <MapPin className="w-3.5 h-3.5 text-slate-600 dark:text-slate-400" />
                              <span>Voir sur la carte</span>
                            </button>

                            <a
                              href={getGoogleMapsDirUrl(br.location.coordinates.lat, br.location.coordinates.lng)}
                              target="_blank"
                              rel="noreferrer"
                              className="min-h-[44px] sm:min-h-0 py-1.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg flex items-center justify-center gap-1.5 transition-colors shadow-2xs"
                            >
                              <Navigation className="w-3.5 h-3.5" />
                              <span>Itinéraire Google Maps</span>
                            </a>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          {/* TAB 2: SERVICES & PAIEMENTS */}
          {activeTab === 'services' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Services & Produits */}
              <div className="bg-slate-50 dark:bg-slate-800/70 p-5 rounded-2xl border border-slate-200 dark:border-slate-700">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider mb-3 flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  Prestations & Services proposés
                </h3>
                <ul className="space-y-2.5">
                  {business.details.services.map((service, idx) => (
                    <li key={idx} className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 font-medium">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400 mt-1.5 shrink-0" />
                      <span>{service}</span>
                    </li>
                  ))}
                </ul>

                {business.details.facilities && (
                  <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-700">
                    <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider mb-2.5">
                      Équipements & Commodités
                    </h4>
                    <div className="flex flex-wrap gap-2">
                      {business.details.facilities.map((fac, idx) => (
                        <span key={idx} className="text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 px-3 py-1 rounded-lg">
                          ✓ {fac}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Payment Methods Gabon */}
              <div className="bg-slate-50 dark:bg-slate-800/70 p-5 rounded-2xl border border-slate-200 dark:border-slate-700">
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wider mb-3 flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  Moyens de paiement acceptés
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                  Réglez vos achats ou prestations selon vos préférences au Gabon :
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {business.details.paymentMethods.map((method, idx) => {
                    const isAirtel = method.toLowerCase().includes('airtel');
                    const isMoov = method.toLowerCase().includes('moov');
                    return (
                      <div
                        key={idx}
                        className={`p-3 rounded-xl border flex items-center gap-2.5 text-xs font-bold ${
                          isAirtel
                            ? 'bg-red-50/80 dark:bg-red-950/50 border-red-200 dark:border-red-800/70 text-red-900 dark:text-red-200'
                            : isMoov
                            ? 'bg-blue-50/80 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800/70 text-blue-900 dark:text-blue-200'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200'
                        }`}
                      >
                        <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span>{method}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: REVIEWS & RATINGS */}
          {activeTab === 'reviews' && (
            <div className="space-y-6">
              
              {/* Ratings Summary Header */}
              <div className="bg-gradient-to-r from-slate-900 to-slate-800 text-white p-5 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-4 border border-slate-700/60">
                <div className="flex items-center gap-4 text-center sm:text-left">
                  <div className="text-4xl font-black text-amber-400">
                    {business.rating}
                  </div>
                  <div>
                    <div className="flex items-center gap-1 text-amber-400">
                      {[1, 2, 3, 4, 5].map(star => (
                        <Star
                          key={star}
                          className={`w-4 h-4 ${star <= Math.round(business.rating) ? 'fill-current' : 'text-slate-600'}`}
                        />
                      ))}
                    </div>
                    <p className="text-xs text-slate-300 mt-1">
                      Basé sur {businessReviews.length} avis d'utilisateurs certifiés
                    </p>
                  </div>
                </div>

                <div className="text-xs text-slate-300 max-w-xs text-center sm:text-right">
                  Partagez votre expérience réelle pour guider les citoyens et touristes au Gabon.
                </div>
              </div>

              {/* Add Review Form */}
              <form onSubmit={handleReviewSubmit} className="bg-slate-50 dark:bg-slate-800/70 p-5 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-4">
                <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Star className="w-4 h-4 text-amber-500 fill-amber-500" />
                  Publier votre avis sur cet établissement
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Votre Nom & Prénom</label>
                    <input
                      type="text"
                      required
                      value={authorName}
                      onChange={e => setAuthorName(e.target.value)}
                      placeholder="Ex : Guy Ondo"
                      className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-base md:text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Votre Ville de résidence</label>
                    <input
                      type="text"
                      value={authorCity}
                      onChange={e => setAuthorCity(e.target.value)}
                      placeholder="Ex : Libreville, Port-Gentil, Franceville..."
                      className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-base md:text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                {/* Rating selection */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Votre évaluation globale</label>
                  <div className="flex items-center flex-wrap gap-1.5 sm:gap-2">
                    {[1, 2, 3, 4, 5].map(st => (
                      <button
                        type="button"
                        key={st}
                        onClick={() => setRating(st)}
                        className={`min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 p-1.5 rounded-lg transition-transform hover:scale-110 flex items-center justify-center ${
                          st <= rating ? 'text-amber-500' : 'text-slate-300 dark:text-slate-600'
                        }`}
                      >
                        <Star className="w-6 h-6 fill-current" />
                      </button>
                    ))}
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-300 ml-1">
                      {rating} / 5 étoiles
                    </span>
                  </div>
                </div>

                {/* Comment */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Votre commentaire détaillé</label>
                  <textarea
                    required
                    rows={3}
                    value={comment}
                    onChange={e => setComment(e.target.value)}
                    placeholder="Qualité de service, accueil, ponctualité, respect des tarifs..."
                    className="w-full px-3 py-2 text-base md:text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
                  />
                </div>

                {reviewSuccess && (
                  <div className="p-3 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 text-xs font-semibold rounded-lg border border-emerald-200 dark:border-emerald-800 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <span>Votre avis a été publié avec succès et contribue à la réputation de l'entreprise !</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submittingReview}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-0 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl transition-colors shadow-2xs flex items-center justify-center gap-2"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{submittingReview ? 'Publication...' : 'Envoyer mon avis'}</span>
                </button>
              </form>

              {/* Existing Reviews List */}
              <div className="space-y-3">
                <h4 className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  Tous les commentaires ({businessReviews.length})
                </h4>

                {businessReviews.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 italic py-4 text-center">
                    Aucun avis pour le moment. Soyez le premier à donner votre avis !
                  </p>
                ) : (
                  businessReviews.map(rev => (
                    <div key={rev.id} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800/50 space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 rounded-full bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 font-bold text-xs flex items-center justify-center">
                            {rev.authorName.charAt(0)}
                          </div>
                          <div>
                            <span className="font-bold text-xs text-slate-900 dark:text-slate-100 block">{rev.authorName}</span>
                            <span className="text-[10px] text-slate-400 dark:text-slate-500">{rev.authorCity || 'Gabon'} • {new Date(rev.createdAt).toLocaleDateString('fr-FR')}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-0.5 text-amber-500">
                          {[1, 2, 3, 4, 5].map(s => (
                            <Star
                              key={s}
                              className={`w-3.5 h-3.5 ${s <= rev.rating ? 'fill-current' : 'text-slate-200 dark:text-slate-700'}`}
                            />
                          ))}
                        </div>
                      </div>

                      <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                        {rev.comment}
                      </p>

                      {/* Business Response if any */}
                      {rev.businessResponse && (
                        <div className="mt-3 p-3 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-100 dark:border-emerald-800/70 text-xs">
                          <div className="font-bold text-emerald-900 dark:text-emerald-300 mb-1 flex items-center gap-1.5">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            Réponse de {business.name} :
                          </div>
                          <p className="text-slate-700 dark:text-slate-300 italic">
                            "{rev.businessResponse.comment}"
                          </p>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* TAB 4: SIGNALEMENT D'ERREURS */}
          {activeTab === 'report' && (
            <div className="max-w-xl mx-auto py-2 sm:py-4">
              <form onSubmit={handleReportSubmit} className="bg-slate-50 dark:bg-slate-800/70 p-4 sm:p-6 rounded-2xl border border-slate-200 dark:border-slate-700 space-y-4">
                <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
                  <AlertTriangle className="w-5 h-5 shrink-0" />
                  <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
                    Signaler une information incorrecte
                  </h3>
                </div>

                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Aidez la communauté gabonaise à maintenir un annuaire de qualité. Votre signalement sera vérifié par notre équipe de modération.
                </p>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Motif du signalement</label>
                  <select
                    value={reportReason}
                    onChange={e => setReportReason(e.target.value)}
                    className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-base md:text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
                  >
                    <option value="wrong_address">Adresse ou localisation GPS erronée</option>
                    <option value="wrong_phone">Numéro de téléphone non fonctionnel</option>
                    <option value="closed">Entreprise définitivement fermée</option>
                    <option value="fraud">Suspicion de fraude ou fausse entreprise</option>
                    <option value="other">Autre problème d'information</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Détails de l'anomalie constatée</label>
                  <textarea
                    required
                    rows={3}
                    value={reportDetails}
                    onChange={e => setReportDetails(e.target.value)}
                    placeholder="Précisez la bonne adresse, le bon numéro ou la raison de votre signalement..."
                    className="w-full px-3 py-2 text-base md:text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">Votre email (optionnel, pour suivi)</label>
                  <input
                    type="email"
                    value={reporterEmail}
                    onChange={e => setReporterEmail(e.target.value)}
                    placeholder="votre-email@domaine.ga"
                    className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-base md:text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
                  />
                </div>

                {reportSubmitted ? (
                  <div className="p-3 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 text-xs font-bold rounded-lg border border-emerald-200 dark:border-emerald-800">
                    Merci ! Votre signalement a été transmis à l'équipe d'administration de Gabon Business Map.
                  </div>
                ) : (
                  <button
                    type="submit"
                    className="w-full min-h-[44px] sm:min-h-0 py-2.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-xl transition-colors shadow-2xs"
                  >
                    Transmettre le signalement
                  </button>
                )}
              </form>
            </div>
          )}

        </div>

        {/* Discrete Owner / Representative Management Strip */}
        <div className="border-t border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-3 bg-slate-50/90 dark:bg-slate-900/95 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 shrink-0">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {business.claimed
              ? 'Établissement déjà revendiqué — vous souhaitez signaler une modification ou demander un retrait ?'
              : 'Vous êtes propriétaire ou représentant de cet établissement ?'}
          </p>
          <button
            type="button"
            onClick={() => openClaimModal(business.claimed ? 'correction' : 'claim')}
            className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors cursor-pointer shrink-0"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>Gérer cette fiche (Revendiquer / Corriger / Supprimer)</span>
          </button>
        </div>
      </div>

      {/* Claim / Correction / Removal Modal */}
      {isClaimModalOpen && (
        <div
          className="fixed inset-0 z-60 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-2.5 md:p-4 overflow-y-auto animate-in fade-in duration-150"
          onClick={() => setIsClaimModalOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="claim-modal-title"
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-2xl w-full max-w-[95vw] md:max-w-xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden max-h-[90dvh] md:max-h-[90vh] my-auto flex flex-col"
            onClick={e => e.stopPropagation()}
          >
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h3 id="claim-modal-title" className="text-base font-extrabold text-slate-900 dark:text-white">
                  Gérer cette fiche entreprise
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                  {business.name} • {business.location.city}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsClaimModalOpen(false)}
                className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer flex items-center justify-center shrink-0"
                aria-label="Fermer la fenêtre de demande"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {claimSuccess ? (
              <div className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1">
                <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/80 flex items-start gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-emerald-900 dark:text-emerald-200">
                      Demande transmise avec succès
                    </p>
                    <p className="text-xs text-emerald-800 dark:text-emerald-300/90 leading-relaxed">
                      Votre demande concernant <strong>{business.name}</strong> a bien été enregistrée. L’équipe d’administration de Gabon Business Map la vérifiera et vous contactera via vos coordonnées fournies.
                    </p>
                  </div>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setIsClaimModalOpen(false)}
                    className="min-h-[44px] sm:min-h-0 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-colors cursor-pointer"
                  >
                    Fermer
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmitClaimRequest} className="p-4 sm:p-5 space-y-4 overflow-y-auto flex-1">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-2">
                    Objet de votre demande *
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setClaimRequestType('claim')}
                      className={`min-h-[44px] p-3 rounded-xl border text-left transition-all cursor-pointer ${
                        claimRequestType === 'claim'
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500 text-emerald-900 dark:text-emerald-200'
                          : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-bold text-xs">
                        <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span>Revendiquer</span>
                      </div>
                      <p className="text-[11px] opacity-80 mt-1">Gérer cette fiche en tant que propriétaire</p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setClaimRequestType('correction')}
                      className={`min-h-[44px] p-3 rounded-xl border text-left transition-all cursor-pointer ${
                        claimRequestType === 'correction'
                          ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-500 text-amber-900 dark:text-amber-200'
                          : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-bold text-xs">
                        <FileEdit className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                        <span>Corriger</span>
                      </div>
                      <p className="text-[11px] opacity-80 mt-1">Téléphone, adresse, horaires, secteur...</p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setClaimRequestType('removal')}
                      className={`min-h-[44px] p-3 rounded-xl border text-left transition-all cursor-pointer ${
                        claimRequestType === 'removal'
                          ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-500 text-rose-900 dark:text-rose-200'
                          : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-bold text-xs">
                        <Trash2 className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                        <span>Supprimer</span>
                      </div>
                      <p className="text-[11px] opacity-80 mt-1">Dépublier ou retirer cette fiche</p>
                    </button>
                  </div>
                </div>

                {claimRequestType === 'claim' && !isLoggedUser && (
                  <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/70 text-[11px] text-blue-800 dark:text-blue-200 leading-relaxed">
                    Astuce : si vous êtes connecté à votre compte avant l’envoi, l’accès à votre Espace Entreprise sera activé automatiquement dès validation par l’administrateur.
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Nom complet *
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={120}
                      value={claimRequesterName}
                      onChange={e => setClaimRequesterName(e.target.value)}
                      placeholder="Ex: Jean-Marc Ndong"
                      className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-base md:text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Fonction / lien avec l’entreprise *
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={100}
                      value={claimRequesterRole}
                      onChange={e => setClaimRequesterRole(e.target.value)}
                      placeholder="Ex: Gérant, Directeur, Représentant"
                      className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-base md:text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Téléphone de contact *
                    </label>
                    <input
                      type="tel"
                      required
                      minLength={6}
                      maxLength={40}
                      value={claimPhone}
                      onChange={e => setClaimPhone(e.target.value)}
                      placeholder="+241 07 XX XX XX"
                      className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-base md:text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      Email professionnel *
                    </label>
                    <input
                      type="email"
                      required
                      maxLength={160}
                      value={claimEmail}
                      onChange={e => setClaimEmail(e.target.value)}
                      placeholder="contact@entreprise.ga"
                      className="w-full min-h-[44px] sm:min-h-0 px-3 py-2 text-base md:text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Précisions de la demande *
                  </label>
                  <textarea
                    required
                    rows={4}
                    minLength={5}
                    maxLength={2000}
                    value={claimDetails}
                    onChange={e => setClaimDetails(e.target.value)}
                    placeholder={
                      claimRequestType === 'claim'
                        ? 'Indiquez votre justificatif de lien (NIF, RCCM, adresse officielle ou site web de l’établissement)...'
                        : claimRequestType === 'correction'
                        ? 'Précisez les informations exactes à mettre à jour (nouveau numéro, adresse, horaires, catégorie)...'
                        : 'Expliquez le motif de la demande de suppression ou dépublication (fermeture définitive, doublon, opposition)...'
                    }
                    className="w-full px-3 py-2 text-base md:text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                {claimError && (
                  <div
                    role="alert"
                    className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs font-semibold text-rose-700 dark:text-rose-300"
                  >
                    {claimError}
                  </div>
                )}

                <div className="pt-2 flex flex-col gap-3 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>Traitement par l’administration sous 24 à 72h ouvrées.</span>
                    {onOpenLegalModal && (
                      <button
                        type="button"
                        onClick={() => onOpenLegalModal('policy')}
                        className="font-bold text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                        <span>Politique de gestion des fiches</span>
                      </button>
                    )}
                  </div>

                  <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsClaimModalOpen(false)}
                    className="min-h-[44px] sm:min-h-0 px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors cursor-pointer"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    disabled={claimSubmitting}
                    className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-xl shadow-xs transition-colors cursor-pointer"
                  >
                    {claimSubmitting ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Envoi en cours...</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-3.5 h-3.5" />
                        <span>Envoyer la demande</span>
                      </>
                    )}
                  </button>
                  </div>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Lightbox Modal */}
      {lightboxIndex !== null && business.images && (
        <div 
          className="fixed inset-0 z-60 bg-black/95 backdrop-blur-md flex flex-col items-center justify-center p-4 animate-in fade-in duration-200"
          onClick={() => setLightboxIndex(null)}
        >
          {/* Top Bar */}
          <div className="absolute top-4 left-4 right-4 flex items-center justify-between text-white z-10 gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-extrabold text-sm truncate">{business.name}</span>
              <span className="text-xs text-slate-400 shrink-0">
                Photo {lightboxIndex + 1} / {business.images.length}
              </span>
            </div>
            <button
              onClick={() => setLightboxIndex(null)}
              aria-label="Fermer la galerie"
              className="min-h-[44px] min-w-[44px] p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-colors flex items-center justify-center shrink-0"
            >
              <X className="w-6 h-6" />
            </button>
          </div>

          {/* Main Image */}
          <div 
            className="relative max-w-4xl max-h-[80dvh] flex items-center justify-center"
            onClick={e => e.stopPropagation()}
          >
            {business.images[lightboxIndex] && business.images[lightboxIndex].trim() ? (
              <img
                src={business.images[lightboxIndex]}
                alt=""
                className="max-w-full max-h-[80dvh] object-contain rounded-2xl shadow-2xl"
              />
            ) : null}
          </div>

          {/* Controls Prev/Next */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              setLightboxIndex((lightboxIndex - 1 + business.images.length) % business.images.length);
            }}
            className="min-h-[44px] min-w-[44px] absolute left-2 sm:left-4 top-1/2 -translate-y-1/2 p-2.5 sm:p-3 rounded-full bg-white/10 hover:bg-white/25 text-white transition-colors flex items-center justify-center"
            title="Photo précédente"
          >
            <ChevronLeft className="w-6 h-6" />
          </button>

          <button
            onClick={(e) => {
              e.stopPropagation();
              setLightboxIndex((lightboxIndex + 1) % business.images.length);
            }}
            className="min-h-[44px] min-w-[44px] absolute right-2 sm:right-4 top-1/2 -translate-y-1/2 p-2.5 sm:p-3 rounded-full bg-white/10 hover:bg-white/25 text-white transition-colors flex items-center justify-center"
            title="Photo suivante"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
        </div>
      )}
    </div>
  );
};
