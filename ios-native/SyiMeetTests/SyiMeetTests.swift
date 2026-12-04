import XCTest
@testable import SyiMeet

final class SyiMeetTests: XCTestCase {

    func testUserModelAvatarURLResolution() {
        let relative = UserModel(avatar: "/uploads/avatars/alice.png")
        XCTAssertEqual(relative.resolvedAvatarURL(), "https://syichat.com/uploads/avatars/alice.png")

        let noLeadingSlash = UserModel(profileImage: "assets/default.jpg")
        XCTAssertEqual(noLeadingSlash.resolvedAvatarURL(), "https://syichat.com/assets/default.jpg")

        let absolute = UserModel(profileImageUrl: "https://cdn.example.com/u1.png")
        XCTAssertEqual(absolute.resolvedAvatarURL(), "https://cdn.example.com/u1.png")

        let empty = UserModel()
        XCTAssertEqual(empty.resolvedAvatarURL(), "")
    }

    func testUserModelFlexibleJSONDecoding() throws {
        let json = """
        {
            "id": 42,
            "username": "debjit",
            "name": "Debjit",
            "is_guest": 0,
            "avatar": "/img/avatar.png"
        }
        """.data(using: .utf8)!

        let user = try JSONDecoder().decode(UserModel.self, from: json)
        XCTAssertEqual(user.id, "42")
        XCTAssertEqual(user.displayName, "Debjit")
        XCTAssertFalse(user.isGuest)
        XCTAssertEqual(user.resolvedAvatarURL(), "https://syichat.com/img/avatar.png")
    }

    func testTokenResponseWebSocketFallback() {
        let brokenSFU = TokenResponse(
            token: "jwt_123",
            serverUrl: "wss://sfu.syichat.com",
            url: "wss://sfu.syichat.com"
        )
        XCTAssertEqual(brokenSFU.resolvedWsURL(), "wss://kynitik.com")

        let liveSFU = TokenResponse(
            token: "jwt_123",
            serverUrl: "wss://kynitik.com"
        )
        XCTAssertEqual(liveSFU.resolvedWsURL(), "wss://kynitik.com")

        let httpUpgrade = TokenResponse(
            token: "jwt_123",
            wsUrl: "https://sfu.example.com"
        )
        XCTAssertEqual(httpUpgrade.resolvedWsURL(), "wss://sfu.example.com")
    }

    func testRoomCodeSanitization() {
        XCTAssertEqual(
            MeetingApiService.cleanRoomCode("https://syimeet.com/?room=AbC-DeFg-HiJ "),
            "abc-defg-hij"
        )
        XCTAssertEqual(
            MeetingApiService.cleanRoomCode("syimeet://join?room=Test-Room&extra=1"),
            "test-room"
        )
        XCTAssertEqual(
            MeetingApiService.cleanRoomCode("  my room 101  "),
            "myroom101"
        )
    }

    func testWhiteboardPacketSerialization() throws {
        let packet = WhiteboardNetworkPacket(
            type: "wb_stroke",
            sender: "Alice",
            strokeWidth: 8.0,
            isEraser: false,
            color: "#8B5CF6",
            points: [DrawPointData(x: 12.5, y: 24.0)]
        )
        let data = try JSONEncoder().encode(packet)
        let decoded = try JSONDecoder().decode(WhiteboardNetworkPacket.self, from: data)
        XCTAssertEqual(decoded.type, "wb_stroke")
        XCTAssertEqual(decoded.points?.count, 1)
        XCTAssertEqual(decoded.color, "#8B5CF6")
    }
}
