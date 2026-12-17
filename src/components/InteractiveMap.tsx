import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { 
  Navigation, 
  MapPin, 
  Layers, 
  Compass, 
  Search, 
  Filter, 
  CheckCircle2, 
  Star, 
  ExternalLink, 
  Maximize2, 
  Minimize2, 
  Phone, 
  MessageSquare,
  Crosshair,
  ArrowRight,
  List,
  Map as MapIcon
} from 'lucide-react';
import { Business, Province, BusinessCategory } from '../types';
import { PROVINCES, CATEGORIES } from '../data/gabonData';
import { calculateDistanceKm, getSectorPinColor, isBusinessOpenNow } from '../utils/geo';

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeSafeUrl(value: unknown, fallback: string): string {
  const raw = String(value ?? '').trim();
  if (!raw) return fallback;
  if (/^https?:\/\//i.test(raw) || raw.startsWith('/')) {
    return escapeHtml(raw);
  }
  return fallback;
}

interface InteractiveMapProps {
  businesses: Business[];
  selectedBusiness?: Business | null;
  onSelectBusiness: (business: Business) => void;
  userCoords: { lat: number; lng: number } | null;
  setUserCoords: (coords: { lat: number; lng: number } | null) => void;
  initialProvinceId?: string;
  initialCategoryId?: string;
}

export const InteractiveMap: React.FC<InteractiveMapProps> = ({
  businesses,
  selectedBusiness,
  onSelectBusiness,
  userCoords,
  setUserCoords,
  initialProvinceId,
  initialCategoryId
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const highlightLayerRef = useRef<L.LayerGroup | null>(null);
  const canvasRendererRef = useRef<L.Canvas | null>(null);
  const userMarkerRef = useRef<L.Marker | null>(null);

  const [activeProvince, setActiveProvince] = useState<string>(initialProvinceId || 'all');
  const [selectedCategory, setSelectedCategory] = useState<string>(initialCategoryId || 'all');
  const [verifiedOnly, setVerifiedOnly] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [showAgencies, setShowAgencies] = useState<boolean>(true);
  const [isLocating, setIsLocating] = useState<boolean>(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(true);
  const [mobileViewMode, setMobileViewMode] = useState<'map' | 'list'>('map');
  const [visibleSidebarCount, setVisibleSidebarCount] = useState<number>(50);

  useEffect(() => {
    if (initialProvinceId !== undefined) {
      setActiveProvince(initialProvinceId || 'all');
    }
  }, [initialProvinceId]);

  useEffect(() => {
    if (initialCategoryId !== undefined) {
      setSelectedCategory(initialCategoryId || 'all');
    }
  }, [initialCategoryId]);

  useEffect(() => {
    setVisibleSidebarCount(50);
  }, [activeProvince, selectedCategory, verifiedOnly, searchQuery]);

  // Filter businesses for map markers
  const filteredBusinesses = businesses.filter(b => {
    if (activeProvince !== 'all') {
      const parentMatch = b.location.provinceCode === activeProvince;
      const branchMatch = b.branches?.some(br => br.location.provinceCode === activeProvince);
      if (!parentMatch && !branchMatch) return false;
    }
    if (selectedCategory !== 'all' && b.category !== selectedCategory) return false;
    if (verifiedOnly && b.status !== 'verified') return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchName = b.name.toLowerCase().includes(q);
      const matchCity = b.location.city.toLowerCase().includes(q);
      const matchDistrict = b.location.district.toLowerCase().includes(q);
      const matchService = b.details.services.some(s => s.toLowerCase().includes(q));
      const matchBranch = b.branches?.some(br => 
        br.name.toLowerCase().includes(q) ||
        br.location.city.toLowerCase().includes(q) ||
        br.location.district.toLowerCase().includes(q) ||
        br.location.address.toLowerCase().includes(q)
      );
      if (!matchName && !matchCity && !matchDistrict && !matchService && !matchBranch) return false;
    }
    return true;
  });

  // Calculate distance if user coords available
  const businessesWithDistance = filteredBusinesses.map(b => {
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
    if (a.distance !== null && b.distance !== null) {
      return a.distance - b.distance;
    }
    return b.rating - a.rating;
  });

  // Initialize Leaflet Map
  useEffect(() => {
    if (!mapContainerRef.current) return;
    if (mapInstanceRef.current) return; // already initialized

    // Center on Gabon
    const initialLat = -0.8037;
    const initialLng = 11.6094;
    const initialZoom = 7;

    const map = L.map(mapContainerRef.current, {
      center: [initialLat, initialLng],
      zoom: initialZoom,
      zoomControl: false
    });

    // Clean OpenStreetMap tiles
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors | Gabon Business Map',
      maxZoom: 19
    }).addTo(map);

    // Reposition zoom control to top right
    L.control.zoom({ position: 'topright' }).addTo(map);

    const markersLayer = L.layerGroup().addTo(map);
    const highlightLayer = L.layerGroup().addTo(map);
    const canvasRenderer = L.canvas({ padding: 0.5 });
    markersLayerRef.current = markersLayer;
    highlightLayerRef.current = highlightLayer;
    canvasRendererRef.current = canvasRenderer;
    mapInstanceRef.current = map;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      markersLayerRef.current = null;
      highlightLayerRef.current = null;
      canvasRendererRef.current = null;
    };
  }, []);

  // Recalculate Leaflet container dimensions on view/sidebar toggle and window/container resize
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    const triggerInvalidate = () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.invalidateSize({ pan: false });
      }
    };

    const timer = setTimeout(triggerInvalidate, 80);
    window.addEventListener('resize', triggerInvalidate);

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && mapContainerRef.current) {
      ro = new ResizeObserver(() => triggerInvalidate());
      ro.observe(mapContainerRef.current);
    }

    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', triggerInvalidate);
      if (ro) ro.disconnect();
    };
  }, [mobileViewMode, isSidebarOpen]);

  // Update Markers on filteredBusinesses change (Canvas mode above 150 markers for 60fps performance)
  useEffect(() => {
    const map = mapInstanceRef.current;
    const markersLayer = markersLayerRef.current;
    const canvasRenderer = canvasRendererRef.current;
    if (!map || !markersLayer) return;

    markersLayer.clearLayers();
    const useCanvasMode = filteredBusinesses.length > 150 && Boolean(canvasRenderer);

    filteredBusinesses.forEach(business => {
      const pinColor = getSectorPinColor(business.category);
      const safeDomId = business.id.replace(/[^a-zA-Z0-9_-]/g, '');

      const marker: L.Layer & { bindPopup: Function; on: Function; addTo: Function } = useCanvasMode
        ? L.circleMarker(
            [business.location.coordinates.lat, business.location.coordinates.lng],
            {
              renderer: canvasRenderer!,
              radius: 7,
              fillColor: pinColor,
              color: '#ffffff',
              weight: 2,
              opacity: 1,
              fillOpacity: 0.92
            }
          )
        : L.marker(
            [business.location.coordinates.lat, business.location.coordinates.lng],
            {
              icon: L.divIcon({
                className: 'custom-map-marker',
                html: `
                  <div style="position: relative; width: 36px; height: 42px; display: flex; align-items: center; justify-content: center; cursor: pointer;">
                    <svg viewBox="0 0 36 42" width="36" height="42" fill="none" xmlns="http://www.w3.org/2000/svg">
                      <path d="M18 0C8.05887 0 0 8.05887 0 18C0 27.5 18 42 18 42C18 42 36 27.5 36 18C36 8.05887 27.9411 0 18 0Z" fill="${pinColor}"/>
                      <circle cx="18" cy="16" r="10" fill="white"/>
                      <circle cx="18" cy="16" r="6" fill="${pinColor}"/>
                    </svg>
                    ${business.status === 'verified' ? `
                      <div style="position: absolute; top: -2px; right: -2px; background: #009e60; border-radius: 50%; width: 14px; height: 14px; border: 2px solid white; display: flex; align-items: center; justify-content: center; color: white; font-size: 8px; font-weight: bold;">
                        ✓
                      </div>
                    ` : ''}
                  </div>
                `,
                iconSize: [36, 42],
                iconAnchor: [18, 42],
                popupAnchor: [0, -40]
              })
            }
          );

      // Lazy Popup Builder (generates DOM string only when clicked)
      marker.bindPopup(() => {
        const openStatus = isBusinessOpenNow(business.details.openingHours);
        const defaultCover = 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?w=400';
        const coverUrl = sanitizeSafeUrl(business.coverImage, defaultCover);
        const safeName = escapeHtml(business.name);
        const safeCity = escapeHtml(business.location.city);
        const safeSector = escapeHtml(business.subCategory || business.category);
        const safeDistrict = business.location.district ? `${escapeHtml(business.location.district)}, ` : '';
        const safeAddress = escapeHtml(business.location.address);
        const safeStatusText = escapeHtml(openStatus.statusText);

        return `
          <div class="gbm-popup-surface" style="width: 270px; font-family: 'Plus Jakarta Sans', system-ui, sans-serif;">
            <div style="position: relative; height: 100px; width: 100%; overflow: hidden; background: #1e293b;">
              <img src="${coverUrl}" alt="${safeName}" style="width: 100%; height: 100%; object-fit: cover;" onerror="this.src='${defaultCover}'" />
              <div style="position: absolute; top: 8px; left: 8px; background: rgba(15, 23, 42, 0.78); backdrop-filter: blur(4px); color: white; font-size: 10px; font-weight: 700; padding: 2px 6px; border-radius: 4px;">
                ${safeCity}
              </div>
              ${business.status === 'verified' ? `
                <div style="position: absolute; top: 8px; right: 8px; background: #009e60; color: white; font-size: 10px; font-weight: 700; padding: 2px 6px; border-radius: 4px; display: flex; align-items: center; gap: 3px;">
                  Vérifié
                </div>
              ` : ''}
            </div>
            <div style="padding: 12px;">
              <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 4px;">
                <span style="font-size: 11px; font-weight: 600; color: ${pinColor}; text-transform: uppercase;">
                  ${safeSector}
                </span>
                <div style="display: flex; align-items: center; gap: 3px; font-size: 12px; font-weight: 700; color: #f59e0b;">
                  ★ ${business.rating} <span class="gbm-popup-muted" style="font-size: 10px; font-weight: normal;">(${business.reviewsCount})</span>
                </div>
              </div>
              <h4 class="gbm-popup-title" style="font-size: 14px; font-weight: 700; margin: 0 0 4px 0; line-height: 1.2;">
                ${safeName}
              </h4>
              <p class="gbm-popup-muted" style="font-size: 11px; margin: 0 0 8px 0; line-height: 1.3;">
                📍 ${safeDistrict}${safeAddress}
              </p>
              <div style="font-size: 11px; margin-bottom: 10px; display: flex; align-items: center; gap: 6px;">
                <span style="display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: ${openStatus.isOpen ? '#10b981' : '#ef4444'};"></span>
                <span style="color: ${openStatus.isOpen ? '#10b981' : '#ef4444'}; font-weight: 600;">
                  ${safeStatusText}
                </span>
              </div>
              <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px;">
                <button 
                  id="popup-btn-view-${safeDomId}"
                  style="background: #009e60; color: white; border: none; border-radius: 6px; padding: 6px 10px; font-size: 11px; font-weight: 700; cursor: pointer; text-align: center; transition: background 0.15s;"
                >
                  Voir la fiche
                </button>
                <a 
                  href="https://www.google.com/maps/dir/?api=1&destination=${business.location.coordinates.lat},${business.location.coordinates.lng}"
                  target="_blank"
                  rel="noreferrer"
                  class="gbm-popup-route-btn"
                  style="text-decoration: none; border-radius: 6px; padding: 6px 10px; font-size: 11px; font-weight: 600; text-align: center; display: flex; align-items: center; justify-content: center; gap: 4px;"
                >
                  Itinéraire
                </a>
              </div>
            </div>
          </div>
        `;
      }, { maxWidth: 280, closeButton: true });

      marker.on('popupopen', () => {
        setTimeout(() => {
          const btn = document.getElementById(`popup-btn-view-${safeDomId}`);
          if (btn) {
            btn.onclick = () => {
              onSelectBusiness(business);
            };
          }
        }, 50);
      });

      marker.addTo(markersLayer);

      // Render Agency / Branch Markers if enabled
      if (showAgencies && business.branches && business.branches.length > 0) {
        business.branches.forEach(branch => {
          if (activeProvince !== 'all' && branch.location.provinceCode !== activeProvince) return;

          if (searchQuery.trim()) {
            const q = searchQuery.toLowerCase();
            const matchBranch = branch.name.toLowerCase().includes(q) ||
              branch.location.city.toLowerCase().includes(q) ||
              branch.location.district.toLowerCase().includes(q) ||
              business.name.toLowerCase().includes(q);
            if (!matchBranch) return;
          }

          const safeBranchDomId = branch.id.replace(/[^a-zA-Z0-9_-]/g, '');

          const branchMarker: L.Layer & { bindPopup: Function; on: Function; addTo: Function } = useCanvasMode
            ? L.circleMarker(
                [branch.location.coordinates.lat, branch.location.coordinates.lng],
                {
                  renderer: canvasRenderer!,
                  radius: 5,
                  fillColor: '#2563eb',
                  color: '#ffffff',
                  weight: 1.5,
                  opacity: 1,
                  fillOpacity: 0.9
                }
              )
            : L.marker(
                [branch.location.coordinates.lat, branch.location.coordinates.lng],
                {
                  icon: L.divIcon({
                    className: 'custom-map-branch-marker',
                    html: `
                      <div style="position: relative; width: 32px; height: 38px; display: flex; align-items: center; justify-content: center; cursor: pointer;">
                        <svg viewBox="0 0 36 42" width="32" height="38" fill="none" xmlns="http://www.w3.org/2000/svg">
                          <path d="M18 0C8.05887 0 0 8.05887 0 18C0 27.5 18 42 18 42C18 42 36 27.5 36 18C36 8.05887 27.9411 0 18 0Z" fill="#1e293b"/>
                          <circle cx="18" cy="16" r="10" fill="white"/>
                          <circle cx="18" cy="16" r="6" fill="${pinColor}"/>
                        </svg>
                        <div style="position: absolute; top: -3px; right: -3px; background: #2563eb; border-radius: 50%; width: 15px; height: 15px; border: 2px solid white; display: flex; align-items: center; justify-content: center; color: white; font-size: 8px; font-weight: 800;" title="Agence locale">
                          AG
                        </div>
                      </div>
                    `,
                    iconSize: [32, 38],
                    iconAnchor: [16, 38],
                    popupAnchor: [0, -36]
                  })
                }
              );

          branchMarker.bindPopup(() => {
            const safeBranchName = escapeHtml(branch.name);
            const safeParentName = escapeHtml(business.name);
            const safeBrDistrict = branch.location.district ? `${escapeHtml(branch.location.district)}, ` : '';
            const safeBrAddress = escapeHtml(branch.location.address);
            const safeBrCity = escapeHtml(branch.location.city);
            const safeBrPhone = branch.contact?.phone ? escapeHtml(branch.contact.phone) : '';

            return `
              <div style="width: 270px; font-family: 'Plus Jakarta Sans', system-ui, sans-serif;">
                <div style="background: #0f172a; padding: 10px 12px; color: white; border-radius: 8px 8px 0 0;">
                  <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 2px;">
                    <span style="font-size: 10px; font-weight: 700; color: #38bdf8; text-transform: uppercase;">
                      Agence locale
                    </span>
                    <span style="font-size: 9px; font-weight: 700; background: ${branch.gpsPrecision === 'exact' ? '#059669' : '#d97706'}; color: white; padding: 1px 5px; border-radius: 4px;">
                      ${branch.gpsPrecision === 'exact' ? 'GPS Exact' : 'GPS Approx'}
                    </span>
                  </div>
                  <div style="font-size: 13px; font-weight: 800; color: white; line-height: 1.2;">
                    ${safeBranchName}
                  </div>
                  <div style="font-size: 10px; color: #94a3b8;">
                    Rattachée à : ${safeParentName}
                  </div>
                </div>
                <div class="gbm-popup-surface" style="padding: 12px; border-radius: 0 0 8px 8px;">
                  <p class="gbm-popup-muted" style="font-size: 11px; margin: 0 0 6px 0; line-height: 1.3;">
                    📍 ${safeBrDistrict}${safeBrAddress}, <strong>${safeBrCity}</strong>
                  </p>
                  ${safeBrPhone ? `
                    <p style="font-size: 11px; color: #38bdf8; margin: 0 0 8px 0; font-weight: 600;">
                      📞 ${safeBrPhone}
                    </p>
                  ` : ''}
                  <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 6px;">
                    <button 
                      id="popup-btn-branch-view-${safeBranchDomId}"
                      style="background: #009e60; color: white; border: none; border-radius: 6px; padding: 6px 8px; font-size: 11px; font-weight: 700; cursor: pointer; text-align: center;"
                    >
                      Fiche société
                    </button>
                    <a 
                      href="https://www.google.com/maps/dir/?api=1&destination=${branch.location.coordinates.lat},${branch.location.coordinates.lng}"
                      target="_blank"
                      rel="noreferrer"
                      class="gbm-popup-route-btn"
                      style="text-decoration: none; border-radius: 6px; padding: 6px 8px; font-size: 11px; font-weight: 600; text-align: center; display: flex; align-items: center; justify-content: center; gap: 3px;"
                    >
                      Itinéraire
                    </a>
                  </div>
                </div>
              </div>
            `;
          }, { maxWidth: 280, closeButton: true });

          branchMarker.on('popupopen', () => {
            setTimeout(() => {
              const btn = document.getElementById(`popup-btn-branch-view-${safeBranchDomId}`);
              if (btn) {
                btn.onclick = () => {
                  onSelectBusiness(business);
                };
              }
            }, 50);
          });

          branchMarker.addTo(markersLayer);
        });
      }
    });
  }, [filteredBusinesses, onSelectBusiness, showAgencies, activeProvince, searchQuery]);

  // Fly to province when activeProvince changes
  const handleSelectProvince = (provId: string) => {
    setActiveProvince(provId);
    const map = mapInstanceRef.current;
    if (!map) return;

    if (provId === 'all') {
      map.flyTo([-0.8037, 11.6094], 7, { duration: 1.2 });
    } else {
      const province = PROVINCES.find(p => p.id === provId);
      if (province) {
        map.flyTo([province.coordinates.lat, province.coordinates.lng], province.zoomLevel, {
          duration: 1.4
        });
      }
    }
  };

  // Highlight & fly to selected business without rebuilding all markers
  useEffect(() => {
    const map = mapInstanceRef.current;
    const highlightLayer = highlightLayerRef.current;
    if (!map || !highlightLayer) return;

    highlightLayer.clearLayers();
    if (!selectedBusiness) return;

    const pinColor = getSectorPinColor(selectedBusiness.category);
    const highlightIcon = L.divIcon({
      className: 'custom-map-marker-selected',
      html: `
        <div style="position: relative; width: 42px; height: 48px; display: flex; align-items: center; justify-content: center; transform: scale(1.15);">
          <svg viewBox="0 0 36 42" width="36" height="42" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M18 0C8.05887 0 0 8.05887 0 18C0 27.5 18 42 18 42C18 42 36 27.5 36 18C36 8.05887 27.9411 0 18 0Z" fill="${pinColor}"/>
            <circle cx="18" cy="16" r="10" fill="white"/>
            <circle cx="18" cy="16" r="6" fill="${pinColor}"/>
          </svg>
        </div>
      `,
      iconSize: [42, 48],
      iconAnchor: [21, 48]
    });

    L.marker(
      [selectedBusiness.location.coordinates.lat, selectedBusiness.location.coordinates.lng],
      { icon: highlightIcon, interactive: false, zIndexOffset: 1000 }
    ).addTo(highlightLayer);

    map.flyTo(
      [selectedBusiness.location.coordinates.lat, selectedBusiness.location.coordinates.lng],
      14,
      { duration: 1.2 }
    );
  }, [selectedBusiness]);

  // Locate User
  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      setGeoError("La géolocalisation n'est pas prise en charge par votre navigateur.");
      return;
    }

    setIsLocating(true);
    setGeoError(null);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const coords = {
          lat: position.coords.latitude,
          lng: position.coords.longitude
        };
        setUserCoords(coords);
        setIsLocating(false);

        const map = mapInstanceRef.current;
        if (!map) return;

        // Fly to user
        map.flyTo([coords.lat, coords.lng], 13, { duration: 1.5 });

        // User Marker
        if (userMarkerRef.current) {
          userMarkerRef.current.remove();
        }

        const userIcon = L.divIcon({
          className: 'user-location-marker',
          html: `
            <div style="position: relative; width: 24px; height: 24px;">
              <div style="position: absolute; inset: 0; background: #3b82f6; border-radius: 50%; opacity: 0.35; animation: ping-subtle 2s infinite;"></div>
              <div style="position: absolute; inset: 3px; background: #2563eb; border: 2.5px solid white; border-radius: 50%; box-shadow: 0 4px 6px rgba(0,0,0,0.2);"></div>
            </div>
          `,
          iconSize: [24, 24],
          iconAnchor: [12, 12]
        });

        const userMarker = L.marker([coords.lat, coords.lng], { icon: userIcon })
          .bindPopup(`
            <div class="gbm-popup-surface" style="padding: 8px; font-size: 12px; font-weight: 600;">
              📍 Vous êtes ici<br/>
              <span class="gbm-popup-muted" style="font-size: 10px;">Précision : ~${Math.round(position.coords.accuracy)} mètres</span>
            </div>
          `)
          .addTo(map);

        userMarkerRef.current = userMarker;
      },
      (error) => {
        setIsLocating(false);
        if (error.code === error.PERMISSION_DENIED) {
          setGeoError("Autorisation de géolocalisation refusée.");
        } else {
          setGeoError("Impossible de déterminer votre position actuelle.");
        }
      },
      { timeout: 10000, enableHighAccuracy: true }
    );
  };

  return (
    <div className="relative w-full h-[calc(100dvh-4rem)] flex flex-col overflow-hidden bg-slate-100 dark:bg-slate-950">
      
      {/* Top Filter Bar (Overlaid on Map) */}
      <div className="z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-3 md:px-4 py-2 md:py-2.5 shadow-sm shrink-0">
        <div className="max-w-7xl mx-auto flex flex-col lg:flex-row lg:items-center justify-between gap-2 md:gap-3">
          
          {/* Quick Province Selector Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0 scrollbar-none w-full lg:w-auto lg:flex-1 min-w-0">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider shrink-0 mr-1 flex items-center gap-1">
              <Compass className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              Provinces :
            </span>
            <button
              onClick={() => handleSelectProvince('all')}
              className={`min-h-[38px] md:min-h-0 px-2.5 py-1 text-xs font-semibold rounded-lg shrink-0 transition-all ${
                activeProvince === 'all'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              Tout le Gabon ({businesses.length})
            </button>
            {PROVINCES.map(p => {
              const countInProv = businesses.filter(b => b.location.provinceCode === p.id).length;
              return (
                <button
                  key={p.id}
                  onClick={() => handleSelectProvince(p.id)}
                  className={`min-h-[38px] md:min-h-0 px-2.5 py-1 text-xs font-semibold rounded-lg shrink-0 transition-all flex items-center gap-1.5 ${
                    activeProvince === p.id
                      ? 'bg-slate-900 dark:bg-emerald-600 text-white shadow-xs'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                  title={`${p.name} (Chef-lieu: ${p.capital})`}
                >
                  <span>{p.name}</span>
                  {countInProv > 0 && (
                    <span className={`text-[10px] px-1.5 rounded-full ${
                      activeProvince === p.id ? 'bg-emerald-500 text-white' : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'
                    }`}>
                      {countInProv}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Search & Sector Filters in the top bar */}
          <div className="flex flex-col md:flex-row items-stretch md:items-center gap-2 w-full lg:w-auto lg:ml-auto shrink-0">
            {/* Search input */}
            <div className="relative flex-1 md:w-48">
              <Search className="w-4 h-4 md:w-3.5 md:h-3.5 text-slate-400 dark:text-slate-500 absolute left-3 md:left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Filtrer la carte..."
                className="w-full min-h-[44px] md:min-h-0 pl-9 md:pl-8 pr-7 py-2 md:py-1.5 text-base md:text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-emerald-500 focus:bg-white dark:focus:bg-slate-800"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xs p-1"
                >
                  ✕
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 md:gap-2">
              {/* Category Select */}
              <select
                value={selectedCategory}
                onChange={e => setSelectedCategory(e.target.value)}
                className="flex-1 min-w-0 min-h-[44px] md:min-h-0 px-2.5 py-2 md:py-1.5 text-base md:text-xs font-medium bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-emerald-500 text-slate-700 dark:text-slate-200 truncate"
              >
                <option value="all">Tous les secteurs ({CATEGORIES.length})</option>
                {CATEGORIES.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              {/* Verified Toggle */}
              <button
                onClick={() => setVerifiedOnly(!verifiedOnly)}
                className={`min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 p-2 md:px-2.5 md:py-1.5 text-xs font-semibold rounded-lg border transition-all flex items-center justify-center gap-1.5 shrink-0 ${
                  verifiedOnly
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300'
                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
                title="Afficher uniquement les fiches certifiées vérifiées"
              >
                <CheckCircle2 className="w-4 h-4 md:w-3.5 md:h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span className="hidden md:inline">Vérifiées</span>
              </button>

              {/* Agences Locales Toggle */}
              <button
                onClick={() => setShowAgencies(!showAgencies)}
                className={`min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 p-2 md:px-2.5 md:py-1.5 text-xs font-semibold rounded-lg border transition-all flex items-center justify-center gap-1.5 shrink-0 ${
                  showAgencies
                    ? 'bg-indigo-50 dark:bg-indigo-950/60 border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300'
                    : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
                title="Afficher ou masquer les agences et succursales locales"
              >
                <Layers className="w-4 h-4 md:w-3.5 md:h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span className="hidden md:inline">Agences</span>
              </button>

              {/* Geolocate Button */}
              <button
                onClick={handleLocateMe}
                disabled={isLocating}
                className={`min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 p-2 md:px-2.5 md:py-1.5 text-xs font-semibold rounded-lg border transition-all flex items-center justify-center gap-1.5 shrink-0 ${
                  userCoords
                    ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-300'
                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
                title="Centrer la carte sur ma position actuelle"
              >
                <Crosshair className={`w-4 h-4 md:w-3.5 md:h-3.5 ${isLocating ? 'animate-spin text-blue-600 dark:text-blue-400' : 'text-blue-500 dark:text-blue-400'}`} />
                <span className="hidden md:inline">
                  {isLocating ? 'Localisation...' : userCoords ? 'Autour de moi' : 'Près de moi'}
                </span>
              </button>

              {/* Toggle Sidebar (Desktop/Tablet only) */}
              <button
                onClick={() => setIsSidebarOpen(!isSidebarOpen)}
                className="hidden md:inline-flex p-1.5 text-xs font-semibold rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 shrink-0"
                title={isSidebarOpen ? "Masquer la liste latérale" : "Afficher la liste latérale"}
              >
                {isSidebarOpen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        </div>

        {geoError && (
          <div className="mt-1.5 text-xs text-rose-600 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 px-3 py-1 rounded border border-rose-200 dark:border-rose-800">
            {geoError}
          </div>
        )}
      </div>

      {/* Mobile Portrait Segmented Toggle: Vue Carte / Vue Liste */}
      <div className="md:hidden grid grid-cols-2 gap-1.5 px-3 py-2 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <button
          type="button"
          onClick={() => setMobileViewMode('map')}
          className={`min-h-[44px] rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all border ${
            mobileViewMode === 'map'
              ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
              : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
          }`}
        >
          <MapIcon className="w-4 h-4" />
          <span>Vue Carte</span>
        </button>

        <button
          type="button"
          onClick={() => setMobileViewMode('list')}
          className={`min-h-[44px] rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all border ${
            mobileViewMode === 'list'
              ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
              : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
          }`}
        >
          <List className="w-4 h-4" />
          <span>Vue Liste ({businessesWithDistance.length})</span>
        </button>
      </div>

      {/* Main Map Body: Leaflet Map on Left & Results Sidebar on Right (Desktop >= 768px) */}
      <div className="relative flex-1 w-full flex flex-col md:flex-row overflow-hidden min-h-0">

        {/* Leaflet Map Canvas (Left main area on Desktop >= 768px) */}
        <div
          className={
            mobileViewMode === 'map'
              ? 'flex-1 min-w-0 w-full min-h-[calc(100dvh-180px)] md:min-h-0 h-full relative'
              : 'hidden md:block flex-1 min-w-0 w-full h-full relative'
          }
        >
          <div ref={mapContainerRef} className="w-full h-full z-10" />

          {/* Legend Overlay at bottom-left */}
          <div className="absolute bottom-4 left-4 z-20 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md rounded-xl p-3 border border-slate-200 dark:border-slate-700 shadow-md text-xs hidden md:block max-w-xs">
            <div className="font-bold text-slate-800 dark:text-slate-100 mb-1.5 flex items-center justify-between">
              <span>Secteurs d'activité</span>
              <span className="text-[10px] text-slate-500 dark:text-slate-400 font-normal">
                {filteredBusinesses.length} entreprise(s) affichée(s)
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[11px] text-slate-600 dark:text-slate-300">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#0284c7]"></span>
                <span className="truncate">Banque & Finance</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#ea580c]"></span>
                <span className="truncate">Pétrole & Mines</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#0d9488]"></span>
                <span className="truncate">Hôtellerie & Tourisme</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#16a34a]"></span>
                <span className="truncate">Santé & Pharmacie</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#2563eb]"></span>
                <span className="truncate">Télécoms & Tech</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#059669]"></span>
                <span className="truncate">Agro-industrie & Forêt</span>
              </div>
            </div>
          </div>
        </div>

        {/* Side Panel: Results List synced with Map (Right sidebar on Desktop >= 768px) */}
        <aside
          className={`${mobileViewMode === 'list' ? 'flex' : 'hidden'} ${
            isSidebarOpen ? 'md:flex' : 'md:hidden'
          } w-full md:w-96 shrink-0 bg-white dark:bg-slate-900 md:border-l border-slate-200 dark:border-slate-800 z-20 flex-col shadow-xl h-full overflow-hidden`}
        >
          <div className="p-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between bg-slate-50 dark:bg-slate-800/70">
            <div>
              <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                Entreprises sur la carte
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {businessesWithDistance.length} résultat(s) correspondant(s)
              </p>
            </div>
            <button
              type="button"
              onClick={() => setMobileViewMode('map')}
              className="md:hidden min-h-[44px] px-3 text-xs font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 rounded-lg"
            >
              Retour carte
            </button>
          </div>

          {/* List */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 p-2 space-y-1.5">
            {businessesWithDistance.length === 0 ? (
              <div className="p-8 text-center text-slate-500 dark:text-slate-400 text-xs">
                <Compass className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
                Aucune entreprise ne correspond à vos filtres dans cette zone.
                <div className="mt-2">
                  <button
                    onClick={() => {
                      setActiveProvince('all');
                      setSelectedCategory('all');
                      setSearchQuery('');
                    }}
                    className="text-emerald-600 dark:text-emerald-400 font-semibold underline"
                  >
                    Réinitialiser les filtres
                  </button>
                </div>
              </div>
            ) : (
              <>
                {businessesWithDistance.slice(0, visibleSidebarCount).map(b => {
                  const pinColor = getSectorPinColor(b.category);
                  const isSelected = selectedBusiness?.id === b.id;
                  const openStatus = isBusinessOpenNow(b.details.openingHours);

                  return (
                    <div
                      key={b.id}
                      onClick={() => onSelectBusiness(b)}
                      className={`p-3 rounded-xl border transition-all cursor-pointer ${
                        isSelected
                          ? 'border-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/40 shadow-xs'
                          : 'border-slate-200/80 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-slate-50/70 dark:hover:bg-slate-800/60 bg-white dark:bg-slate-900'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        {(b.logo && b.logo.trim()) || (b.coverImage && b.coverImage.trim()) ? (
                          <img
                            src={(b.logo && b.logo.trim()) || (b.coverImage && b.coverImage.trim()) || ''}
                            alt={b.name}
                            className="w-12 h-12 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0 bg-slate-100 dark:bg-slate-800"
                            onError={(e: any) => {
                              e.target.src = 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?w=100';
                            }}
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-lg bg-emerald-600 text-white font-black text-xs flex items-center justify-center shrink-0 border border-slate-200 dark:border-slate-700">
                            {(b.name || 'G').slice(0, 2).toUpperCase()}
                          </div>
                        )}

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-1 mb-0.5">
                            <span 
                              className="text-[10px] font-bold uppercase truncate"
                              style={{ color: pinColor }}
                            >
                              {b.subCategory || b.category}
                            </span>
                            <div className="flex items-center gap-1 text-xs font-bold text-amber-600 dark:text-amber-400 shrink-0">
                              <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                              <span>{b.rating}</span>
                              <span className="text-[10px] text-slate-400 dark:text-slate-500 font-normal">({b.reviewsCount})</span>
                            </div>
                          </div>

                          <h4 className="font-bold text-xs text-slate-900 dark:text-slate-100 truncate flex items-center gap-1">
                            {b.name}
                            {b.status === 'verified' && (
                              <span title="Vérifié">
                                <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              </span>
                            )}
                          </h4>

                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            📍 {b.location.city} • {b.location.district || b.location.province}
                          </p>

                          <div className="flex items-center justify-between mt-2 pt-1.5 border-t border-slate-100 dark:border-slate-800 text-[10px]">
                            <div className="flex items-center gap-1.5">
                              <span className={`w-1.5 h-1.5 rounded-full ${openStatus.isOpen ? 'bg-emerald-500' : 'bg-rose-500'}`} />
                              <span className={openStatus.isOpen ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-slate-500 dark:text-slate-400'}>
                                {openStatus.statusText}
                              </span>
                            </div>

                            {b.distance !== undefined && b.distance !== null && (
                              <span className="font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60 px-1.5 py-0.5 rounded">
                                à {b.distance} km
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
                {businessesWithDistance.length > visibleSidebarCount && (
                  <div className="p-2 pt-3">
                    <button
                      type="button"
                      onClick={() => setVisibleSidebarCount(prev => prev + 50)}
                      className="w-full min-h-[44px] md:min-h-0 py-2.5 px-3 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-bold border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
                    >
                      Afficher 50 de plus ({businessesWithDistance.length - visibleSidebarCount} restante(s))
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
