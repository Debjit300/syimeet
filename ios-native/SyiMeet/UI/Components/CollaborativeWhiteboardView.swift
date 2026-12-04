import SwiftUI

struct CollaborativeWhiteboardView: View {
    let paths: [WhiteboardPath]
    let onAddPath: (WhiteboardPath) -> Void
    let onClearBoard: () -> Void
    let onClose: () -> Void

    private let paletteHexes = [
        "#FFFFFF",
        "#8B5CF6",
        "#38BDF8",
        "#10B981",
        "#F59E0B",
        "#EF4444"
    ]

    @State private var selectedHex: String = "#8B5CF6"
    @State private var selectedStrokeWidth: CGFloat = 8
    @State private var isEraserMode: Bool = false
    @State private var activePoints: [CGPoint] = []

    var body: some View {
        VStack(spacing: 0) {
            // Header
            HStack {
                HStack(spacing: 10) {
                    Image(systemName: "pencil.tip")
                        .font(.system(size: 16, weight: .bold))
                        .foregroundColor(.white)
                        .frame(width: 32, height: 32)
                        .background(SyiTheme.purple)
                        .clipShape(Circle())

                    VStack(alignment: .leading, spacing: 1) {
                        Text("Collaborative Whiteboard")
                            .font(.system(size: 16, weight: .bold))
                            .foregroundColor(.white)
                        Text("Live synced with room participants")
                            .font(.system(size: 11))
                            .foregroundColor(SyiTheme.textSecondary)
                    }
                }

                Spacer()

                HStack(spacing: 8) {
                    Button(action: onClearBoard) {
                        Image(systemName: "trash.fill")
                            .font(.system(size: 16))
                            .foregroundColor(SyiTheme.red)
                            .frame(width: 36, height: 36)
                    }

                    Button(action: onClose) {
                        Image(systemName: "xmark")
                            .font(.system(size: 16, weight: .bold))
                            .foregroundColor(.white)
                            .frame(width: 36, height: 36)
                    }
                }
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
            .background(SyiTheme.surface)

            // Drawing Canvas
            Canvas { context, _ in
                for item in paths {
                    drawStroke(points: item.points, color: item.swiftUIColor, width: item.strokeWidth, in: &context)
                }
                if activePoints.count > 1 {
                    let activeColor = isEraserMode
                        ? Color(hex: "#0F172A")!
                        : (Color(hex: selectedHex) ?? SyiTheme.purple)
                    let activeWidth: CGFloat = isEraserMode ? 32 : selectedStrokeWidth
                    drawStroke(points: activePoints, color: activeColor, width: activeWidth, in: &context)
                }
            }
            .background(Color(red: 15/255, green: 23/255, blue: 42/255))
            .gesture(
                DragGesture(minimumDistance: 0)
                    .onChanged { value in
                        activePoints.append(value.location)
                    }
                    .onEnded { _ in
                        guard !activePoints.isEmpty else { return }
                        let newPath = WhiteboardPath(
                            points: activePoints,
                            colorHex: isEraserMode ? "#0F172A" : selectedHex,
                            strokeWidth: isEraserMode ? 32 : selectedStrokeWidth,
                            isEraser: isEraserMode,
                            senderName: "You"
                        )
                        onAddPath(newPath)
                        activePoints = []
                    }
            )

            // Bottom Palette Toolbar
            HStack {
                HStack(spacing: 8) {
                    ForEach(paletteHexes, id: \.self) { hex in
                        let isSelected = !isEraserMode && selectedHex == hex
                        Circle()
                            .fill(Color(hex: hex) ?? .white)
                            .frame(width: 28, height: 28)
                            .overlay(
                                Circle()
                                    .stroke(isSelected ? Color.white : SyiTheme.borderSubtle, lineWidth: isSelected ? 2.5 : 1)
                            )
                            .onTapGesture {
                                selectedHex = hex
                                isEraserMode = false
                            }
                    }
                }

                Spacer()

                HStack(spacing: 8) {
                    Button {
                        isEraserMode = false
                    } label: {
                        Image(systemName: "pencil")
                            .font(.system(size: 16, weight: .bold))
                            .foregroundColor(.white)
                            .frame(width: 36, height: 36)
                            .background(!isEraserMode ? SyiTheme.purple : SyiTheme.card)
                            .clipShape(Circle())
                    }

                    Button {
                        isEraserMode = true
                    } label: {
                        Image(systemName: "eraser.fill")
                            .font(.system(size: 15, weight: .bold))
                            .foregroundColor(.white)
                            .frame(width: 36, height: 36)
                            .background(isEraserMode ? SyiTheme.purple : SyiTheme.card)
                            .clipShape(Circle())
                    }

                    Button {
                        if selectedStrokeWidth == 4 {
                            selectedStrokeWidth = 8
                        } else if selectedStrokeWidth == 8 {
                            selectedStrokeWidth = 14
                        } else {
                            selectedStrokeWidth = 4
                        }
                    } label: {
                        Circle()
                            .fill(Color.white)
                            .frame(width: min(16, max(6, selectedStrokeWidth)), height: min(16, max(6, selectedStrokeWidth)))
                            .frame(width: 36, height: 36)
                            .background(SyiTheme.card)
                            .clipShape(Circle())
                    }
                }
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 10)
            .background(SyiTheme.surface)
            .clipShape(RoundedRectangle(cornerRadius: 20))
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
        }
        .background(SyiTheme.background.ignoresSafeArea())
    }

    private func drawStroke(points: [CGPoint], color: Color, width: CGFloat, in context: inout GraphicsContext) {
        guard points.count > 1 else { return }
        var path = Path()
        path.move(to: points[0])
        for pt in points.dropFirst() {
            path.addLine(to: pt)
        }
        context.stroke(
            path,
            with: .color(color),
            style: StrokeStyle(lineWidth: width, lineCap: .round, lineJoin: .round)
        )
    }
}
