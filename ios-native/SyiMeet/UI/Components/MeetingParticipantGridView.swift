import LiveKit
import SwiftUI

struct ParticipantEntry: Identifiable {
    let id: String
    let participant: Participant
    let isLocal: Bool
}

struct MeetingParticipantGridView: View {
    let localParticipant: LocalParticipant?
    let remoteParticipants: [RemoteParticipant]
    let activeSpeakers: Set<String>
    let pinnedId: String?
    let onPinParticipant: (String) -> Void

    private var entries: [ParticipantEntry] {
        var list: [ParticipantEntry] = []
        if let local = localParticipant {
            list.append(ParticipantEntry(
                id: local.identity?.stringValue ?? "local",
                participant: local,
                isLocal: true
            ))
        }
        for remote in remoteParticipants {
            list.append(ParticipantEntry(
                id: remote.identity?.stringValue ?? remote.sid?.stringValue ?? UUID().uuidString,
                participant: remote,
                isLocal: false
            ))
        }
        return list
    }

    var body: some View {
        let all = entries

        if let pinnedId,
           let pinnedEntry = all.first(where: { $0.id == pinnedId }) {
            let others = all.filter { $0.id != pinnedId }
            VStack(spacing: 8) {
                tile(for: pinnedEntry, isPinned: true)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)

                if !others.isEmpty {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            ForEach(others) { entry in
                                tile(for: entry, isPinned: false)
                                    .frame(width: 120, height: 130)
                            }
                        }
                    }
                    .frame(height: 130)
                }
            }
        } else {
            switch all.count {
            case 0:
                Color.clear
            case 1:
                tile(for: all[0], isPinned: false)
            case 2:
                VStack(spacing: 8) {
                    ForEach(all) { entry in
                        tile(for: entry, isPinned: false)
                            .frame(maxWidth: .infinity, maxHeight: .infinity)
                    }
                }
            case 3:
                VStack(spacing: 8) {
                    HStack(spacing: 8) {
                        tile(for: all[0], isPinned: false)
                        tile(for: all[1], isPinned: false)
                    }
                    .frame(maxWidth: .infinity, maxHeight: .infinity)

                    tile(for: all[2], isPinned: false)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                }
            case 4:
                VStack(spacing: 8) {
                    HStack(spacing: 8) {
                        tile(for: all[0], isPinned: false)
                        tile(for: all[1], isPinned: false)
                    }
                    .frame(maxWidth: .infinity, maxHeight: .infinity)

                    HStack(spacing: 8) {
                        tile(for: all[2], isPinned: false)
                        tile(for: all[3], isPinned: false)
                    }
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                }
            default:
                ScrollView {
                    LazyVGrid(
                        columns: [
                            GridItem(.flexible(), spacing: 8),
                            GridItem(.flexible(), spacing: 8)
                        ],
                        spacing: 8
                    ) {
                        ForEach(all) { entry in
                            tile(for: entry, isPinned: false)
                                .frame(height: 220)
                        }
                    }
                }
            }
        }
    }

    private func tile(for entry: ParticipantEntry, isPinned: Bool) -> some View {
        VideoParticipantView(
            participant: entry.participant,
            isLocal: entry.isLocal,
            isSpeaking: activeSpeakers.contains(entry.id),
            isPinned: isPinned,
            onPinClicked: { onPinParticipant(entry.id) }
        )
    }
}
