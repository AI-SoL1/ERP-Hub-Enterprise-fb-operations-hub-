require("dotenv").config();

/**
 * Ghi dữ liệu sang file Google Sheet động theo từng cơ sở
 */
async function writeToGoogleSheet(parsedData, reporter, targetWebAppUrl) {
  // CHẶN NGAY LẬP TỨC: Nếu dữ liệu rỗng hoặc không có cơ sở -> Không chạy, không in lỗi
  if (!parsedData || !parsedData.store || parsedData.store === "undefined") {
    return false;
  }

  // Chỉ log lỗi nếu đây là tin nhắn thật (có tên cơ sở hợp lệ) mà URL lại sai
  if (!targetWebAppUrl || targetWebAppUrl.includes("URL_WEB_APP")) {
    console.error(`❌ [Google Sheet] Thiếu URL cấu hình cho: ${parsedData.store}`);
    return false;
  }
  
  try {
    const payload = { 
      ...parsedData, 
      reporter: reporter,
      masterDatabaseId: process.env.MASTER_DATABASE_ID || "",
      customNote: parsedData.customNote || ""
    };
    
    console.log(`📡 [Multi-ERP Dynamic Routing] Đang bắn dữ liệu liên thông sang chi nhánh: [${parsedData.store}]`);

    const response = await fetch(targetWebAppUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      redirect: "follow"
    });

const rawText = await response.text();
    
    // SỬA ĐOẠN NÀY ĐỂ XEM LỖI THỰC TẾ TRONG TERMINAL
    if (response.status !== 200 || rawText.includes("<!DOCTYPE")) {
      console.error("🚨 LỖI TỪ GOOGLE (Raw Data):", rawText); // ◄ SỬA Ở ĐÂY
      return false;
    }

    const result = JSON.parse(rawText);
    return result && result.status === "success";
  } catch (error) {		
    console.error("❌ [Google Sheet] Thất bại khi kết nối tới Apps Script chi nhánh:", error.message);
    return false;
  }
}

module.exports = { writeToGoogleSheet };