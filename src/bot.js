// =========================================================================
// [KHỐI 1: KHỞI TẠO, IMPORT THƯ VIỆN VÀ CẤU HÌNH BIẾN MÔI TRƯỜNG]
// =========================================================================
const { Client, GatewayIntentBits, EmbedBuilder } = require("discord.js");
require("dotenv").config();
const { parseMessage } = require("./services/aiParser");
const { writeToGoogleSheet } = require("./services/googleWorkspace");
// 🛠️ ĐÃ SỬA: Import chuẩn các hàm xử lý từ fuzzyMatcher
const { findBestMatchNVL, refreshNVLFromGoogleSheets, dayBotHoc, dayQuyDoiDonVi } = require("./services/fuzzyMatcher");

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMembers 
  ]
});
global.client = client;

// 🛠️ ĐÃ SỬA: Thay toàn bộ dấu "=" thành dấu ":" để chuẩn cú pháp Object literal
const FIXED_ROLES = {
  adminIt: process.env.ROLE_VP_ADMIN_IT ? `<@${process.env.ROLE_VP_ADMIN_IT}>` : "@Admin IT",
  keToanTong: process.env.ROLE_VP_KE_TOAN ? `<@&${process.env.ROLE_VP_KE_TOAN}>` : "@Kế Toán Tổng",
  thuKhoTong: process.env.ROLE_VP_THU_KHO_SHOP ? `<@&${process.env.ROLE_VP_THU_KHO_SHOP}>` : "@Thủ Kho Tổng"
};

// =========================================================================
// [KHỐI 2: HÀM BỔ TRỢ - ĐỊNH TUYẾN CƠ SỞ TỰ ĐỘNG TỪ FILE VĂN BẢN STORES.CFG]
// =========================================================================
const fs = require("fs");
const path = require("path");

const storesMap = new Map();
const configPath = path.join(__dirname, "../stores.cfg");

function loadStoresConfig() {
  try {
    if (!fs.existsSync(configPath)) {
      console.error("🚨 Không tìm thấy file cấu hình stores.cfg tại thư mục gốc!");
      return;
    }
    const content = fs.readFileSync(configPath, "utf-8");
    const lines = content.split(/\r?\n/);

    lines.forEach(line => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) return;

      const parts = trimmed.split("=");
      if (parts.length < 2) return;

      const storeName = parts[0].trim();
      const rightPart = parts[1].split("|");
      if (rightPart.length < 2) return;

      const channelId = rightPart[0].trim();
      const webAppUrl = rightPart[1].trim();

      if (storeName && channelId && webAppUrl && !webAppUrl.includes("URL_WEB_APP")) {
        storesMap.set(channelId, { storeName, webAppUrl });
      }
    });
    console.log(`ℹ️ [Hệ thống] Đã nạp thành công dữ liệu định tuyến của ${storesMap.size} cơ sở.`);
  } catch (error) {
    console.error("❌ Lỗi khi đọc file stores.cfg:", error.message);
  }
}

loadStoresConfig();

function findStoreRouteByChannelId(channelId) {
  return storesMap.get(channelId) || null;
}

// =========================================================================
// [KHỐI 3: HÀM PHÂN LOẠI VÀ LỌC TỪ KHÓA NGHIÊM NGẶT (CHỐNG NHẢY BỪA)]
// =========================================================================
const ERP_KEYWORDS = {
  ORD: ['ord', 'xin', 'od', 'order', 'đặt', 'đặt hàng'],
  NHAP: ['nhận', 'nhập', 'lấy từ'],
  XUAT: ['xuất hủy', 'hủy', 'xuất đi', 'xuất cho', 'xuất', 'hủy do']
};

function detectReportTypeByContent(cleanContent) {
  const textLower = cleanContent.toLowerCase().trim();

  const hasWordStrict = (keyword) => {
    const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(?:^|[^a-zA-Z0-9À-ỹ_])${escaped}(?:$|[^a-zA-Z0-9À-ỹ_])`, 'i');
    return regex.test(textLower);
  };

  if (ERP_KEYWORDS.NHAP.some(keyword => hasWordStrict(keyword))) {
    if (textLower.includes("đăng nhập") || textLower.includes("dang nhap")) {
      const temp = textLower.replace(/đăng nhập|dang nhap/g, "");
      const stillHasNhap = ERP_KEYWORDS.NHAP.some(k => {
        const escaped = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp(`(?:^|[^a-zA-Z0-9À-ỹ_])${escaped}(?:$|[^a-zA-Z0-9À-ỹ_])`, 'i').test(temp);
      });
      if (!stillHasNhap) return null;
    }
    return "BAO-NHAP";
  }

  if (ERP_KEYWORDS.XUAT.some(keyword => hasWordStrict(keyword))) {
    let temp = textLower.replace(/sản xuất|san xuat|xuất sắc|xuat sac/g, "");
    const stillHasXuat = ERP_KEYWORDS.XUAT.some(k => {
      const escaped = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`(?:^|[^a-zA-Z0-9À-ỹ_])${escaped}(?:$|[^a-zA-Z0-9À-ỹ_])`, 'i').test(temp);
    });
    if (!stillHasXuat) return null;

    if (textLower.includes("hủy") || textLower.includes("tiêu hao") || textLower.includes("hủy do")) {
      return "XUAT-HUY";
    }
    if (textLower.includes("đi") || textLower.includes("cho") || textLower.includes("sang")) {
      return "CHUYEN-DI";
    }
    return "XUAT-HUY"; 
  }

  if (ERP_KEYWORDS.ORD.some(keyword => hasWordStrict(keyword))) {
    if (textLower.includes("xin chào") || textLower.includes("xin cho") || textLower.includes("xin lỗi") || textLower.includes("xin loi")) {
      const temp = textLower.replace(/xin chào|xin cho|xin lỗi|xin loi/g, "");
      const stillHasOrd = ERP_KEYWORDS.ORD.some(k => {
        const escaped = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp(`(?:^|[^a-zA-Z0-9À-ỹ_])${escaped}(?:$|[^a-zA-Z0-9À-ỹ_])`, 'i').test(temp);
      });
      if (!stillHasOrd) return null;
    }
    return "ORD";
  }

  if (hasWordStrict("kiểm kê") || hasWordStrict("kiem ke")) {
    return "KIEM-KE";
  }

  return null; 
}

// =========================================================================
// [KHỐI 4: HÀM XỬ LÝ CHÍNH - PHÂN TÍCH TIN NHẮN BẰNG AI VÀ ĐẨY SỐ LIỆU]
// =========================================================================
async function handleProcessOrder(message, reportType, targetUrl, storeName, staffTitle) {
  if (!message || !message.channel || !message.content) return;

  try {
    const parsedData = await parseMessage(message.content, reportType);

    if (parsedData && parsedData.items && parsedData.items.length > 0) {
      for (let item of parsedData.items) {
        const matchResult = await findBestMatchNVL(item.name, item.unit, targetUrl);
        item.maNVL = matchResult.maNVL;
        
        item.isUnitMismatch = matchResult.isUnitMismatch;
        item.warningMsg = matchResult.warningMsg;
        item.hasConversion = matchResult.hasConversion;

        if (matchResult.success) {
          item.officialName = matchResult.tenNVLOfficial;
          item.officialUnit = matchResult.dvtOfficial;
          
          if (matchResult.hasConversion && matchResult.conversionRate) {
            item.quantity = parseFloat((item.quantity * matchResult.conversionRate).toFixed(2));
          }
        } else {
          item.officialName = item.name;
          item.officialUnit = item.unit || "đơn vị";
        }
      }

      const today = new Date();
      parsedData.date = today.toISOString().split("T")[0];
      parsedData.store = storeName;

      const bâyGiờ = new Date();
      const giờPhútGiây = bâyGiờ.toTimeString().split(' ')[0]; 
      const ngàyThángNăm = `${bâyGiờ.getDate()}/${bâyGiờ.getMonth() + 1}/${bâyGiờ.getFullYear()}`;
      const thờiGianChiTiết = `${giờPhútGiây} ngày ${ngàyThángNăm}`;

      let ghiChúNângCao = "";

      if (reportType === "XUAT-HUY") {
        const nộiDungThô = message.content.toLowerCase();
        if (nộiDungThô.includes("lý do:")) {
          ghiChúNângCao = "🗑️ Lý do hủy: " + message.content.split(/lý do:/i)[1].trim();
        } else if (nộiDungThô.includes("ly do:")) {
          ghiChúNângCao = "🗑️ Lý do hủy: " + message.content.split(/ly do:/i)[1].trim();
        } else {
          ghiChúNângCao = "🗑️ Xuất hủy tiêu hao hệ thống chi nhánh.";
        }
      } else if (reportType === "CHUYEN-DI") {
        let cơSởĐích = "Chi nhánh khác";
        const nộiDungChuyển = message.content.toUpperCase();
        
        if (nộiDungChuyển.includes("SANG") || nộiDungChuyển.includes("CHO")) {
          const mảngTách = message.content.split(/sang|cho/i);
          if (mảngTách.length > 1) {
            cơSởĐích = mảngTách[1].replace(/[\n\r.]+/g, " ").trim();
          }
        }
        ghiChúNângCao = `🚚 Chuyển đi ➔ [${cơSởĐích}] | Thời gian xuất: ${thờiGianChiTiết}`;
      }

      const payloadGửiĐi = { ...parsedData, customNote: ghiChúNângCao };
      const sheetSuccess = await writeToGoogleSheet(payloadGửiĐi, `${message.author.username} (${staffTitle})`, targetUrl);

      if (sheetSuccess) {
        await message.react("✅");
        await sendNoticeMessage(message, reportType, storeName, staffTitle, parsedData.items);
      } else {
        await message.react("⚠️");
        await message.reply(`🚨 **Ghi sổ cái thất bại.** Vui lòng liên hệ Admin hệ thống.`);
      }
    } else {
      if (message.mentions.has(client.user.id)) {
        await message.react("❌");
        await message.reply("📝 **Sai mẫu báo cáo:** Vui lòng nhập đúng cú pháp nghiệp vụ (Số lượng + Tên mặt hàng).");
      }
    }
  } catch (error) {
    console.error("❌ Lỗi xử lý luồng đơn hàng:", error);
    await message.react("🚨");
  }
}

// =========================================================================
// [KHỐI 5: HÀM PHỤ TRỢ - ĐÓNG GÓI VÀ GỬI TIN NHẮN THÔNG BÁO LÊN DISCORD]
// =========================================================================
async function sendNoticeMessage(message, reportType, storeName, staffTitle, items) {
  try {
    const editTag = reportType === "ORD" ? `@everyone\n` : "";
    let noticeContent = "";
    
    const sortedItems = [...items].sort((a, b) => {
      const getPriorityValue = (ma) => {
        if (!ma) return 0;
        const codeUpper = String(ma).toUpperCase();
        if (codeUpper.startsWith("NVL_")) return 3;
        if (codeUpper.startsWith("BTP_")) return 2;
        if (codeUpper.startsWith("ITEM-") || codeUpper.startsWith("ITEM_")) return 1;
        return 0;
      };
      return getPriorityValue(b.maNVL) - getPriorityValue(a.maNVL);
    });

    const itemsList = sortedItems.map(item => {
      const prefix = item.maNVL && item.maNVL !== 'NVL_UNKNOWN' ? `[\`${item.maNVL}\`] ` : `[⚠️ Chưa khớp] `;
      const displayName = item.officialName || item.name;
      const displayUnit = item.officialUnit || item.unit || "đơn vị";
      
      let baseLine = `• ${prefix}${displayName}: **${item.quantity}** ${displayUnit}`;
      
      if (item.hasConversion) {
        baseLine += ` *(${item.warningMsg})*`;
      } else if (item.isUnitMismatch) {
        baseLine += ` ➔ 🔴 **[CẢNH BÁO LỆCH ĐVT]:** Đơn vị gốc trên hệ thống Sheet là \`${displayUnit}\``;
      }
      
      return baseLine;
    }).join("\n");

    if (reportType === "BAO-NHAP") {
      noticeContent = `📦 **XÁC NHẬN PHIẾU BÁO NHẬP NGUYÊN VẬT LIỆU [${storeName}]**\n` +
                      `• **Cơ sở:** \`${storeName}\` | **Nhân sự báo:** ${message.author} (\`${staffTitle}\`)\n` +
                      `• **Chi tiết:**\n${itemsList}\n` +
                      `• **Luồng điều phối:** Đã lưu tab **BAO-NHAP**. Mời ${FIXED_ROLES.keToanTong} rà soát chứng từ.`;
    } else if (reportType === "ORD") {
      noticeContent = `${editTag}🛒 **CẢNH BÁO: ĐƠN ĐẶT HÀNG MỚI (ORD) TRÊN HỆ THỐNG [${storeName}]**\n` +
                      `• **Cơ sở đặt:** \`${storeName}\` | **Người tạo:** ${message.author} (\`${staffTitle}\`)\n` +
                      `• **Danh sách đặt:**\n${itemsList}\n` +
                      `• **Luồng điều phối:** Đã chuyển về tab **ORD**. Mời ${FIXED_ROLES.thuKhoTong} và ${FIXED_ROLES.keToanTong} xử lý đơn kho!`;
    } else if (reportType === "KIEM-KE") {
      noticeContent = `📊 **XÁC NHẬN SỐ LIỆU KIỂM KÊ ĐỊNH KỲ [${storeName}]**\n` +
                      `• **Cơ sở:** \`${storeName}\` | **Nhân sự thực hiện:** ${message.author} (\`${staffTitle}\`)\n` +
                      `• **Danh sách kiểm kê:**\n${itemsList}\n` +
                      `• **Luồng điều phối:** Toàn bộ số liệu thực tế đã cập nhật về tab **KIEM-KE**.`;
    } else if (reportType === "CHUYEN-DI") {
      let cơSởĐích = "Chi nhánh khác";
      const nộiDungChuyển = message.content.toUpperCase();
      if (nộiDungChuyển.includes("SANG") || nộiDungChuyển.includes("CHO")) {
        const mảngTách = message.content.split(/sang|cho/i);
        if (mảngTách.length > 1) cơSởĐích = mảngTách[1].replace(/[\n\r.]+/g, " ").trim();
      }
      noticeContent = `🚚 **XÁC NHẬN PHIẾU ĐIỀU CHUYỂN KHO LIÊN CHI NHÁNH [${storeName}]**\n` +
                      `• **Nơi xuất:** \`${storeName}\` ➔ **Nơi nhận:** \`${cơSởĐích}\`\n` +
                      `• **Nhân sự:** ${message.author} (\`${staffTitle}\`)\n` +
                      `• **Danh sách:**\n${itemsList}\n` +
                      `• **Luồng điều phối:** Đã lưu tab **XUAT**. Mời bộ phận ${FIXED_ROLES.thuKhoTong} lưu giữ chứng từ gốc.`;
    } else if (reportType === "XUAT-HUY") {
      let lýDoHủy = "Xuất hủy tiêu hao hệ thống chi nhánh.";
      const nộiDungThô = message.content.toLowerCase();
      if (nộiDungThô.includes("lý do:")) lýDoHủy = message.content.split(/lý do:/i)[1].trim();
      else if (nộiDungThô.includes("ly do:")) lýDoHủy = message.content.split(/ly do:/i)[1].trim();

      // 🛠️ ĐÃ SỬA: Biến "lý do Hủy" có dấu cách thừa gây crash -> Sửa lại thành lýDoHủy
      noticeContent = `🗑️ **XÁC NHẬN PHIẾU XUẤT HỦY TIÊU HAO [${storeName}]**\n` +
                      `• **Cơ sở báo hủy:** \`${storeName}\` | **Nhân sự:** ${message.author} (\`${staffTitle}\`)\n` +
                      `• **Lý do hủy:** *"${lýDoHủy}"*\n` +
                      `• **Danh sách hủy:**\n${itemsList}\n` +
                      `• **Luồng điều phối:** Đã lưu tab **XUAT**. Mời bộ phận ${FIXED_ROLES.keToanTong} kiểm soát nguyên nhân tiêu hao.`;
    }

    if (noticeContent) {
      await message.channel.send({ content: noticeContent, allowedMentions: { parse: ['roles', 'users'] } });
    }
  } catch (error) {
    console.error("❌ Lỗi gửi thông báo Discord:", error);
  }
}

// =========================================================================
// [KHỐI 6: LUỒNG ĐIỀU PHỐI CHÍNH VÀ TIẾP NHẬN SỰ KIỆN TIN NHẮN DISCORD]
// =========================================================================
client.once("ready", () => {
  console.log(`🤖 ERP Hub Enterprise vận hành ổn định đa kênh dưới tên: ${client.user.tag}`);
});

client.on("messageCreate", async (message) => {
  if (message.author.bot) return;

  const msgContentLower = message.content.toLowerCase().trim();

  // 🛠️ TIẾP NHẬN LỆNH DẠY HỌC QUY ĐỔI ĐƠN VỊ TÍNH NÂNG CAO (!quydoi)
  if (msgContentLower.startsWith("!quydoi ")) {
    const route = findStoreRouteByChannelId(message.channel.id);
    if (!route) {
      return message.reply("🤖 Kênh này chưa được định tuyến liên thông hệ thống ERP.");
    }
    
    const nộiDung = message.content.slice(8).trim();
    if (!nộiDung.includes(":") || !nộiDung.includes("=")) {
      return message.reply("⚠️ **Sai cú pháp quy đổi.** Mẫu chuẩn:\n`!quydoi [Tên chuẩn trên Sheet] : [Đơn vị nhân viên gõ] = [Hệ số]`\n*Ví dụ: `!quydoi Cốt cam : Thùng = 15`*");
    }

    try {
      const parts = nộiDung.split("=");
      const heSoInput = parts[1].trim();
      const leftParts = parts[0].split(":");
      if (leftParts.length < 2) return message.reply("⚠️ Thiếu dấu `:` phân tách Tên và Đơn vị tính.");

      const tenNVLChuan = leftParts[0].trim();
      const dvtGo = leftParts[1].trim();

      await message.channel.sendTyping();
      const res = await dayQuyDoiDonVi(tenNVLChuan, dvtGo, heSoInput, route.webAppUrl);

      if (res.success) {
        return message.reply(`📦 **Thiết lập quy đổi đơn vị thành công!**\nTừ giờ khi gõ sản phẩm **"${res.tenNVL}"** với đơn vị là \`${res.dvtGo}\`, hệ thống sẽ tự động nhân số lượng với **${res.heSo}** để quy đổi về đơn vị gốc chuẩn **"${res.dvtGoc}"** trên Google Sheet.`);
      } else {
        return message.reply(`❌ **Cấu hình thất bại:** ${res.msg}`);
      }
    } catch (err) {
      console.error("❌ Lỗi lưu cấu hình quy đổi đơn vị:", err.message);
      return message.reply("🚨 Hệ thống gặp lỗi kỹ thuật trong lúc ghi nhận bộ quy đổi.");
    }
  }

  // 🔥 [HỆ THỐNG TỰ HỌC]: TIẾP NHẬN LỆNH DẠY HỌC CHỮ VIẾT TẮT DỰA TRÊN TÊN CHUẨN TRÊN GOOGLE SHEET
  if (msgContentLower.startsWith("!day ")) {
    const route = findStoreRouteByChannelId(message.channel.id);
    if (!route) {
      return message.reply("🤖 Kênh này chưa được định tuyến liên thông hệ thống ERP.");
    }
    
    const nộiDung = message.content.slice(5).trim();
    if (!nộiDung.includes("=")) {
      return message.reply("⚠️ **Sai cú pháp.** Hãy gõ theo mẫu:\n`!day [từ viết tắt 1, từ viết tắt 2] = [Tên NVL Chuẩn Trên Sheet]`\n*Ví dụ: `!day costa, costaria = Cà phê Costatica`*");
    }

    const parts = nộiDung.split("=");
    const tuVietTatGoc = parts[0].trim();
    const tenNVLChuanInput = parts[1].trim();

    if (!tuVietTatGoc || !tenNVLChuanInput) {
      return message.reply("⚠️ Từ viết tắt hoặc Tên sản phẩm chuẩn trên Google Sheet không được bỏ trống!");
    }

    try {
      await message.channel.sendTyping();
      const ketQuaHoc = await dayBotHoc(tuVietTatGoc, tenNVLChuanInput, route.webAppUrl);

      if (ketQuaHoc.success) {
        const hienThiTu = ketQuaHoc.danhSachTu.map(t => `\`${t}\``).join(", ");
        return message.reply(`🧠 **Hệ thống đã ghi nhớ từ điển thành công!**\nTừ giờ, các cụm từ viết tắt: ${hienThiTu} sẽ tự động dịch nghĩa thành tên chuẩn: **"${ketQuaHoc.tenNVLOfficial}"**.\n\n*🔄 Sau khi dịch nghĩa, hệ thống sẽ tự động dùng tên chuẩn này để lọc bộ nhớ RAM và lấy ra mã hàng chính xác trên Google Sheet!*`);
      } else {
        return message.reply(`❌ **Dạy học thất bại:** ${ketQuaHoc.msg}`);
      }
    } catch (err) {
      console.error("❌ Lỗi khi thực hiện lưu bài học:", err.message);
      return message.reply("🚨 Hệ thống gặp lỗi kỹ thuật trong lúc ghi nhận bộ nhớ từ điển.");
    }
  }

  // TIẾP NHẬN LỆNH ĐỒNG BỘ NÓNG TỪ KẾ TOÁN/ADMIN TRÊN KÊNH CHAT DISCORD
  if (msgContentLower === "!sync-nvl") {
    const route = findStoreRouteByChannelId(message.channel.id);
    if (!route) {
      return message.reply("🤖 Kênh này chưa được định tuyến liên thông hệ thống ERP.");
    }
    try {
      await message.channel.sendTyping();
      const isSuccess = await refreshNVLFromGoogleSheets(route.webAppUrl);
      if (isSuccess) {
        return message.reply("🔄 **[Hệ thống]** Đã đồng bộ thành công danh mục nguyên vật liệu mới nhất từ Master Google Sheet vào RAM bộ nhớ đệm!");
      } else {
        return message.reply("❌ **[Hệ thống]** Đồng bộ thất bại. Xin vui lòng kiểm tra lại cấu hình hàm `doGet` trên Google Sheet.");
      }
    } catch (err) {
      console.error("❌ Lỗi khi thực hiện đồng bộ danh mục nóng:", err.message);
      return message.reply("🚨 Hệ thống gặp lỗi kỹ thuật trong lúc kéo dữ liệu từ Google Sheets.");
    }
  }

  const isBotMentioned = message.mentions.has(client.user.id);
  const reportType = detectReportTypeByContent(msgContentLower);

  if (!isBotMentioned && !reportType) {
    return;
  }

  try {
    const route = findStoreRouteByChannelId(message.channel.id);
    if (!route) {
      if (isBotMentioned) {
        await message.reply("🤖 Kênh này chưa được cấu hình liên thông dữ liệu ERP của hệ thống. Vui lòng báo Admin!");
      }
      return;
    }

    const { storeName, webAppUrl } = route;
    const finalReportType = reportType || "ORD";

    let staffTitle = "Nhân sự cơ sở";
    if (message.member && message.member.roles && message.member.roles.highest) {
      staffTitle = message.member.roles.highest.name !== "@everyone" 
        ? message.member.roles.highest.name 
        : "Nhân viên";
    }

    await message.channel.sendTyping();
    console.log(`[🤖 Filter Triggered] Tin nhắn hợp lệ. Cơ sở: ${storeName} | Luồng: ${finalReportType} | Nhân sự: ${message.author.username}`);

    await handleProcessOrder(message, finalReportType, webAppUrl, storeName, staffTitle);

  } catch (err) {
    console.error("❌ Lỗi hệ thống khi tiếp nhận và định tuyến tin nhắn:", err.message);
  }
});

client.login(process.env.DISCORD_TOKEN);