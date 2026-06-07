const fs = require('fs');
const path = require('path');

const tuDienPath = path.join(__dirname, '../tudien.json');
const nvlCaches = {};

function loadTuDien() {
    try {
        if (!fs.existsSync(tuDienPath)) {
            fs.writeFileSync(tuDienPath, JSON.stringify({}, null, 4), 'utf8');
        }
        return JSON.parse(fs.readFileSync(tuDienPath, 'utf8'));
    } catch (e) {
        console.error("❌ Lỗi đọc file từ điển:", e);
        return {};
    }
}

/**
 * 🧠 LUẬT MỚI 1: Dạy học từ viết tắt tên sản phẩm
 */
async function dayBotHoc(tuVietTatGoc, tenNVLChuanInput, webAppUrl) {
    try {
        if (!nvlCaches[webAppUrl] || !nvlCaches[webAppUrl].database) {
            await refreshNVLFromGoogleSheets(webAppUrl);
        }
        const cache = nvlCaches[webAppUrl];
        if (!cache || !cache.database) {
            return { success: false, msg: "Không thể kết nối danh mục từ Google Sheet!" };
        }

        const officialItem = cache.database.find(
            item => String(item.tenNVL).toLowerCase().trim() === String(tenNVLChuanInput).toLowerCase().trim()
        );

        if (!officialItem) {
            return { success: false, msg: `Không tìm thấy tên sản phẩm \`${tenNVLChuanInput}\` trên Google Sheet!` };
        }

        const tuDien = loadTuDien();
        const danhSachTu = tuVietTatGoc.split(',').map(t => t.trim()).filter(Boolean);
        
        danhSachTu.forEach(tu => {
            const key = cleanStringForMatch(tu);
            if (key) tuDien[key] = officialItem.tenNVL;
        });
        
        fs.writeFileSync(tuDienPath, JSON.stringify(tuDien, null, 4), 'utf8');
        return { success: true, tenNVLOfficial: officialItem.tenNVL, danhSachTu };
    } catch (e) {
        return { success: false, msg: "Lỗi hệ thống ghi nhận từ điển học tập." };
    }
}

/**
 * 🧠 LUẬT MỚI 2: Lệnh dạy học quy đổi đơn vị tính nâng cao (!quydoi)
 * Cấu trúc lưu: tuDien["__unit_conversions__"][ten_nvl_chuan][dvt_nhan_vien_go] = heSo
 */
async function dayQuyDoiDonVi(tenNVLChuanInput, dvtGoInput, heSoInput, webAppUrl) {
    try {
        if (!nvlCaches[webAppUrl] || !nvlCaches[webAppUrl].database) {
            await refreshNVLFromGoogleSheets(webAppUrl);
        }
        const cache = nvlCaches[webAppUrl];
        if (!cache || !cache.database) return { success: false, msg: "Lỗi đồng bộ dữ liệu kho RAM." };

        const officialItem = cache.database.find(
            item => String(item.tenNVL).toLowerCase().trim() === String(tenNVLChuanInput).toLowerCase().trim()
        );

        if (!officialItem) {
            return { success: false, msg: `Không tìm thấy sản phẩm \`${tenNVLChuanInput}\` để thiết lập quy đổi!` };
        }

        const heSo = parseFloat(heSoInput);
        if (isNaN(heSo) || heSo <= 0) return { success: false, msg: "Hệ số quy đổi phải là số thực lớn hơn 0!" };

        const tuDien = loadTuDien();
        if (!tuDien["__unit_conversions__"]) tuDien["__unit_conversions__"] = {};

        const keyTen = officialItem.tenNVL.toLowerCase().trim();
        const keyDvt = cleanStringForMatch(dvtGoInput);

        if (!tuDien["__unit_conversions__"][keyTen]) tuDien["__unit_conversions__"][keyTen] = {};
        
        tuDien["__unit_conversions__"][keyTen][keyDvt] = {
            dvtGo: dvtGoInput.trim(),
            heSo: heSo,
            dvtGoc: officialItem.tenDVT
        };

        fs.writeFileSync(tuDienPath, JSON.stringify(tuDien, null, 4), 'utf8');
        return { success: true, tenNVL: officialItem.tenNVL, dvtGo: dvtGoInput.trim(), heSo, dvtGoc: officialItem.tenDVT };
    } catch (e) {
        console.error(e);
        return { success: false, msg: "Gặp sự cố khi lưu cấu hình quy đổi." };
    }
}

function levenshteinDistance(s1, s2) {
    const m = s1.length; const n = s2.length; const d = [];
    for (let i = 0; i <= m; i++) d[i] = [i];
    for (let j = 0; j <= n; j++) d[0][j] = j;
    for (let j = 1; j <= n; j++) {
        for (let i = 1; i <= m; i++) {
            if (s1[i - 1] === s2[j - 1]) d[i][j] = d[i - 1][j - 1];
            else d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + 1);
        }
    }
    return d[m][n];
}

function cleanStringForMatch(str) {
    if (!str) return "";
    return String(str).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[đĐ]/g, "d").replace(/[^a-z0-9\s+]/g, "").replace(/\s+/g, ' ').trim();
}

function getSimilarityPercentage(str1, str2) {
    const s1 = cleanStringForMatch(str1); const s2 = cleanStringForMatch(str2);
    if (s1 === s2) return 100;
    if (s1.length === 0 || s2.length === 0) return 0;
    const regexS2 = new RegExp(`\\b${s2}\\b`, 'i');
    const regexS1 = new RegExp(`\\b${s1}\\b`, 'i');
    if (regexS2.test(s1) || regexS1.test(s2)) return 95; 
    const maxLength = Math.max(s1.length, s2.length);
    const distance = levenshteinDistance(s1, s2);
    return ((maxLength - distance) / maxLength) * 100;
}

async function refreshNVLFromGoogleSheets(webAppUrl) {
    try {
        if (!webAppUrl) return false;
        const apiUrl = `${webAppUrl}${webAppUrl.includes('?') ? '&' : '?'}action=getNVL`;
        const response = await fetch(apiUrl);
        if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
        const data = await response.json();
        if (data && Array.isArray(data) && !data.error) {
            nvlCaches[webAppUrl] = { database: data, lastFetchedTime: new Date() };
            return true;
        }
        return false;
    } catch (error) {
        return false;
    }
}

/**
 * 🚀 THUẬT TOÁN KHỚP MỜ ĐÃ ĐƯỢC PHÂN TẦNG ƯU TIÊN: NVL -> BTP -> ITEM VÀ CHECK LỆCH ĐVT
 */
async function findBestMatchNVL(tenAi, dvtAi = '', webAppUrl = '', threshold = 65) {
    if (!webAppUrl) return { success: false, maNVL: 'NVL_UNKNOWN', score: 0 };

    const cache = nvlCaches[webAppUrl];
    if (!cache || (new Date() - cache.lastFetchedTime > 30 * 60 * 1000)) {
        await refreshNVLFromGoogleSheets(webAppUrl);
    }
    const currentDb = nvlCaches[webAppUrl] ? nvlCaches[webAppUrl].database : [];

    let tenDeTimKiem = tenAi; 
    const normalizedAiName = cleanStringForMatch(tenAi);
    const tuDien = loadTuDien();

    // Đối chiếu từ điển viết tắt trước
    for (const [tuVietTat, tenChuan] of Object.entries(tuDien)) {
        if (tuVietTat === "__unit_conversions__") continue;
        const regexTu = new RegExp(`\\b${tuVietTat}\\b`, 'i');
        if (regexTu.test(normalizedAiName)) {
            tenDeTimKiem = normalizedAiName.replace(regexTu, cleanStringForMatch(tenChuan));
            break; 
        }
    }

    let candidatedMatches = [];

    for (const item of currentDb) {
        const baseTextScore = getSimilarityPercentage(tenDeTimKiem, item.tenNVL);
        let currentScore = baseTextScore;

        const isUnitAlign = dvtAi && item.tenDVT && (cleanStringForMatch(item.tenDVT) === cleanStringForMatch(dvtAi));
        if (isUnitAlign && baseTextScore >= 62) {
            currentScore += 10; // Điểm thưởng nếu khớp ĐVT gốc
        }

        // Định hình trọng số ưu tiên: NVL_ (Bậc 3) > BTP_ (Bậc 2) > ITEM- (Bậc 1)
        let priorityWeight = 0;
        const codeUpper = String(item.maNVL).toUpperCase();
        if (codeUpper.startsWith("NVL_")) priorityWeight = 3;
        else if (codeUpper.startsWith("BTP_")) priorityWeight = 2;
        else if (codeUpper.startsWith("ITEM-")) priorityWeight = 1;

        if (currentScore >= threshold && baseTextScore >= 62) {
            candidatedMatches.push({ item, score: currentScore, priorityWeight });
        }
    }

    // ⚡ BỘ SẮP XẾP ƯU TIÊN PHÂN TẦNG: Ưu tiên điểm số trước, nếu điểm số suýt soát hoặc bằng nhau (< 3 điểm lệch), dùng tầng Mã để ép chọn
    candidatedMatches.sort((a, b) => {
        if (Math.abs(a.score - b.score) <= 3) {
            return b.priorityWeight - a.priorityWeight; 
        }
        return b.score - a.score;
    });

    if (candidatedMatches.length > 0) {
        const bestItem = candidatedMatches[0].item;
        const finalScore = candidatedMatches[0].score;

        // 🔍 KIỂM TRA ĐƠN VỊ TÍNH VÀ TRA CỨU HỆ THỐNG TỰ ĐỘNG QUY ĐỔI NÂNG CAO
        const cleanAiUnit = cleanStringForMatch(dvtAi);
        const cleanOfficialUnit = cleanStringForMatch(bestItem.tenDVT);
        
        let isUnitMismatch = false;
        let warningMsg = "";
        let hasConversion = false;
        let conversionRate = 1;

        if (dvtAi && bestItem.tenDVT && cleanAiUnit !== cleanOfficialUnit) {
            const conversions = tuDien["__unit_conversions__"] || {};
            const itemKey = bestItem.tenNVL.toLowerCase().trim();

            if (conversions[itemKey] && conversions[itemKey][cleanAiUnit]) {
                const rule = conversions[itemKey][cleanAiUnit];
                hasConversion = true;
                conversionRate = rule.heSo;
                warningMsg = `🔄 Tự động quy đổi (${rule.heSo} ${rule.dvtGoc} / 1 ${rule.dvtGo})`;
            } else {
                isUnitMismatch = true;
                warningMsg = `⚠️ Lệch ĐVT (Nhập: ${dvtAi} ➔ Gốc trên Sheet: ${bestItem.tenDVT})`;
            }
        }

        return {
            success: true,
            maNVL: bestItem.maNVL,
            tenNVLOfficial: bestItem.tenNVL,
            dvtOfficial: bestItem.tenDVT,
            score: Math.min(Math.round(finalScore), 100),
            isUnitMismatch,
            warningMsg,
            hasConversion,
            conversionRate
        };
    }

    return { success: false, maNVL: 'NVL_UNKNOWN', score: 0 };
}

module.exports = {
    refreshNVLFromGoogleSheets,
    findBestMatchNVL,
    dayBotHoc,
    dayQuyDoiDonVi
};