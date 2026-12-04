import Foundation
import SwiftUI

struct DrawPointData: Codable, Equatable {
    let x: Double
    let y: Double
}

struct WhiteboardPath: Identifiable, Equatable {
    let id: UUID
    let points: [CGPoint]
    let colorHex: String
    let strokeWidth: CGFloat
    let isEraser: Bool
    let senderName: String

    init(
        id: UUID = UUID(),
        points: [CGPoint],
        colorHex: String,
        strokeWidth: CGFloat,
        isEraser: Bool = false,
        senderName: String = ""
    ) {
        self.id = id
        self.points = points
        self.colorHex = colorHex
        self.strokeWidth = strokeWidth
        self.isEraser = isEraser
        self.senderName = senderName
    }

    var swiftUIColor: Color {
        Color(hex: colorHex) ?? Color(hex: "#8B5CF6")!
    }
}

struct WhiteboardNetworkPacket: Codable {
    let type: String
    let sender: String?
    let strokeWidth: Double?
    let isEraser: Bool?
    let color: String?
    let points: [DrawPointData]?
}

extension Color {
    init?(hex: String) {
        var cleaned = hex.trimmingCharacters(in: .whitespacesAndNewlines)
        if cleaned.hasPrefix("#") {
            cleaned.removeFirst()
        }
        guard cleaned.count == 6 || cleaned.count == 8,
              let hexNumber = UInt64(cleaned, radix: 16) else {
            return nil
        }

        if cleaned.count == 6 {
            let r = Double((hexNumber & 0xFF0000) >> 16) / 255.0
            let g = Double((hexNumber & 0x00FF00) >> 8) / 255.0
            let b = Double(hexNumber & 0x0000FF) / 255.0
            self.init(.sRGB, red: r, green: g, blue: b, opacity: 1.0)
        } else {
            let a = Double((hexNumber & 0xFF000000) >> 24) / 255.0
            let r = Double((hexNumber & 0x00FF0000) >> 16) / 255.0
            let g = Double((hexNumber & 0x0000FF00) >> 8) / 255.0
            let b = Double(hexNumber & 0x000000FF) / 255.0
            self.init(.sRGB, red: r, green: g, blue: b, opacity: a)
        }
    }
}
