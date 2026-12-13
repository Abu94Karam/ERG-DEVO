// ES module — الاستيراد من src/core، وما تحتاجه الملفات الأخرى مكشوف عبر window (انظر README).
import { collection, doc, query, getDocs, where } from '../../core/firebase-sdk.js';
import { appId } from '../../core/firebase.js';

// ===== أدوات التحكم بالخريطة =====
window.mapLocateMe = () => {
    if (!window.map) return;
    navigator.geolocation.getCurrentPosition(pos => {
        window.map.setView([pos.coords.latitude, pos.coords.longitude], 16);
        L.marker([pos.coords.latitude, pos.coords.longitude])
            .addTo(window.map)
            .bindPopup('📍 موقعك الحالي').openPopup();
    }, () => window.showNotif("تعذّر تحديد موقعك", "error"));
};

window.mapShowAll = () => {
    if (!window.map || !window._mapMarkers?.length) return;
    const group = L.featureGroup(window._mapMarkers);
    window.map.fitBounds(group.getBounds().pad(0.2));
};

window.mapShowReports = async () => {
    if (!window.map) return;
    try {
        const emergencyColl = collection(db, 'artifacts', appId, 'public', 'data', 'emergency_reports');
        const emergencyQ = (window.userRole === 'leader')
            ? query(emergencyColl, where('parentKey', '==', window.activeKey))
            : emergencyColl;
        let snap;
        if (window.userRole === 'leader' && window.isCompanyOwner === true && window.getMyScopeKeys) {
            // مالك الشركة: بلاغات كل قادة شركته (مقسّمة كل 30 مفتاحاً بسبب حد الاستعلام)
            const keys = (await window.getMyScopeKeys()) || [window.activeKey];
            const parts = [];
            for (let i = 0; i < keys.length; i += 30) {
                for (const _k of keys.slice(i, i + 30)) parts.push(await getDocs(query(emergencyColl, where('parentKey', '==', _k))));
            }
            snap = { forEach: (fn) => parts.forEach(p => p.forEach(fn)) };
        } else {
            snap = await getDocs(emergencyQ);
        }
        snap.forEach(doc => {
            const d = doc.data();
            if (d.location?.lat) {
                L.marker([d.location.lat, d.location.lng], {
                    icon: L.divIcon({
                        className: '',
                        html: '<div style="background:#dc2626;width:32px;height:32px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:16px;border:2px solid white;box-shadow:0 2px 8px rgba(0,0,0,0.5);">🚨</div>',
                        iconSize: [32, 32]
                    })
                }).addTo(window.map)
                  .bindPopup(`<b>${esc(d.memberName)}</b><br>${esc(d.material)}<br>${new Date(d.timestamp).toLocaleString('ar-SA')}`);
            }
        });
        window.showNotif("✅ تم تحميل مواقع البلاغات", "success");
    } catch(e) { window.showNotif("فشل تحميل البلاغات", "error"); }
};

window._mapSatellite = false;
window.toggleMapLayer = () => {
    if (!window.map || !window._darkLayer || !window._satLayer) return;
    window._mapSatellite = !window._mapSatellite;
    if (window._mapSatellite) {
        window.map.removeLayer(window._darkLayer);
        window._satLayer.addTo(window.map);
        window.showNotif("🛰️ وضع القمر الصناعي", "success");
    } else {
        window.map.removeLayer(window._satLayer);
        window._darkLayer.addTo(window.map);
        window.showNotif("🗺️ الخريطة الداكنة", "success");
    }
};


window.initMap = () => { 
    if (map) map.remove(); 
    const el = document.getElementById('mapArea'); 
    if(!el) return; 

    // الطبقة الأساسية (Dark Mode)
    window._darkLayer = L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png');
    const darkLayer = window._darkLayer;
    
    // طبقة الأقمار الصناعية المتطورة
window._satLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        attribution: 'Esri World Imagery'
    });
    const satelliteLayer = window._satLayer;

    map = L.map('mapArea', {
        center: [24.7136, 46.6753],
        zoom: 5,
        layers: [satelliteLayer] // البدء بالأقمار الصناعية
    });

    const baseMaps = {
        "رادار تكتيكي (Dark)": darkLayer,
        "قمر صناعي (Satellite)": satelliteLayer
    };

    L.control.layers(baseMaps).addTo(map);
    window.map = map; window._mapCentered = false; setTimeout(() => map.invalidateSize(), 250);
    window.refreshMapMarkers();
};

        



// --- محرك الرادار التكتيكي (رسم البلاغات على الخريطة) ---
window.markersLayer = null; // طبقة التحكم بالعلامات

window.refreshMapMarkers = () => {
    setTimeout(() => { if (window.refreshPositionMarkers) window.refreshPositionMarkers(); }, 0);
const myReports = window.userRole === 'master'
        ? window.allReports
        : window.allReports.filter(r => (window._myScopeKeys || [window.activeKey]).includes(r.parentKey));
    const reportsToShow = myReports;

    if (window.markersLayer) {
        map.removeLayer(window.markersLayer);
    }

    if (!map) return; // الخريطة لم تفتح بعد
    
    // تنظيف العلامات القديمة إذا وجدت
    if (window.markersLayer) {
        map.removeLayer(window.markersLayer);
    }
    window.markersLayer = L.layerGroup();
    
    if (window.allReports && window.allReports.length > 0) {
        reportsToShow.forEach(r => {
     if (r.coords && r.coords.lat && r.coords.lng && !(r.status === 'ended' && Date.now() - (r.timestamp || 0) > 86400000)) {
                // تحديد لون النقطة حسب الخطورة
                const markerColor = r.priority === 'high' ? '#e11d48' : '#06b6d4'; // أحمر أو سيان
                
                // تصميم أيقونة تكتيكية نابضة
                const icon = L.divIcon({
                    className: 'custom-radar-icon',
                    html: `<div style="background-color: ${markerColor}; width: 18px; height: 18px; border-radius: 50%; border: 3px solid white; box-shadow: 0 0 15px ${markerColor}; animation: pulse 1.5s infinite;"></div>`,
                    iconSize: [18, 18],
                    iconAnchor: [9, 9]
                });
                
                // إضافة العلامة مع نافذة معلومات
                const marker = L.marker([r.coords.lat, r.coords.lng], {icon: icon})
                    .bindPopup(`
                        <div class="text-right font-tajawal" dir="rtl">
                            <strong style="color:${markerColor}; font-size: 16px;">${esc(r.materialName)} (UN ${esc(r.un)})</strong><br>
                            <b>المصدر:</b> ${esc(r.memberName)}<br>
                            <b>الوقت:</b> ${new Date(r.timestamp).toLocaleTimeString('ar-SA')}<br>
                            <span style="font-size: 11px; color: gray;">الحالة: ${r.priority === 'high' ? 'عاجل ⚠️' : 'نشط 📡'}</span>
                        </div>
                    `);
                window.markersLayer.addLayer(marker);
            }
        });
        
window.markersLayer.addTo(map);

        // رسم دائرة العزل حول آخر بلاغ عاجل
        if (window.isolationCircle) {
            map.removeLayer(window.isolationCircle);
            window.isolationCircle = null;
        }
        if (window.evacuationCircle) {
            map.removeLayer(window.evacuationCircle);
            window.evacuationCircle = null;
        }

        const latestHigh = window.allReports.find(r => r.priority === 'high' && r.coords);
        if (latestHigh && latestHigh.coords) {
            const lat = latestHigh.coords.lat;
            const lng = latestHigh.coords.lng;

            // جلب مسافات العزل من المادة النشطة إن وجدت
            const isoMeters = window.activeMaterial
                ? (() => {
                    const raw = window.activeMaterial.isolation?.initial;
                    if (!raw) return 300;
                    const part = window.leakSize === 'small'
                        ? String(raw).split('/')[0]
                        : String(raw).split('/')[1] || String(raw).split('/')[0];
                    const v = parseFloat(String(part).match(/\d+(\.\d+)?/)?.[0] || 300);
                    return String(part).includes('كم') ? v * 1000 : v;
                })()
                : 300;

            const evacMeters = window.activeMaterial
                ? (() => {
                    const raw = window.activeMaterial.isolation?.day;
                    if (!raw) return 1000;
                    const part = window.leakSize === 'small'
                        ? String(raw).split('/')[0]
                        : String(raw).split('/')[1] || String(raw).split('/')[0];
                    const v = parseFloat(String(part).match(/\d+(\.\d+)?/)?.[0] || 1000);
                    return String(part).includes('كم') ? v * 1000 : v;
                })()
                : 1000;

            // دائرة العزل الأولي (حمراء)
            window.isolationCircle = L.circle([lat, lng], {
                radius: isoMeters,
                color: '#ef4444',
                fillColor: '#ef4444',
                fillOpacity: 0.12,
                weight: 2,
                dashArray: '6, 6'
            }).addTo(map).bindPopup(`
                <div dir="rtl" style="text-align:right; font-weight:bold; color:#ef4444;">
                    🔴 منطقة العزل الأولي<br>
                    <span style="color:#334155; font-size:13px;">نطاق: ${isoMeters} متر</span>
                </div>
            `);

            // دائرة الإخلاء (برتقالية)
            window.evacuationCircle = L.circle([lat, lng], {
                radius: evacMeters,
                color: '#f97316',
                fillColor: '#f97316',
                fillOpacity: 0.06,
                weight: 2,
                dashArray: '10, 5'
            }).addTo(map).bindPopup(`
                <div dir="rtl" style="text-align:right; font-weight:bold; color:#f97316;">
                    🟠 منطقة الإخلاء الوقائي<br>
                    <span style="color:#334155; font-size:13px;">نطاق: ${(evacMeters/1000).toFixed(1)} كم</span>
                </div>
            `);

            if (!window._mapCentered) { map.setView([lat, lng], 13); window._mapCentered = true; }
        } else {
            // تركيز على آخر بلاغ عادي
            const latest = window.allReports[0];
            if (latest && latest.coords) {
                if (!window._mapCentered) { map.setView([latest.coords.lat, latest.coords.lng], 14); window._mapCentered = true; }
            }
        }
    }
};







window.genAutoKey = (t) => { const c = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; let k = ""; for (let i = 0; i < 7; i++) k += c.charAt(Math.floor(Math.random() * c.length)); document.getElementById(t).value = (t === 'new_lk' ? 'LDR-' : 'MEM-') + k; };
        
        window.exportRegistryBackup = async () => { const b = new Blob([JSON.stringify({ registry: window.appData, subscribers: window.subscribers, timestamp: Date.now() }, null, 2)], { type: "application/json" }); const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = `ERG_BACKUP.json`; a.click(); };
