import SwiftUI

@main
struct ResellOSApp: App {
    @State private var store = AppStore()

    var body: some Scene {
        WindowGroup {
            ResellOSRootView(store: store)
                .preferredColorScheme(.dark)
                .tint(Theme.cyan)
                .onOpenURL { incoming in
                    store.handleDeepLink(incoming)
                }
        }
    }
}

struct ResellOSRootView: View {
    @Bindable var store: AppStore
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        ZStack(alignment: .top) {
            Theme.bg.ignoresSafeArea()

            if store.isInitialLoading && store.dashboard == nil {
                VStack(spacing: 14) {
                    ProgressView()
                        .tint(Theme.cyan)
                        .scaleEffect(1.2)
                    Text("Loading ResellOS…")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(.white.opacity(0.75))
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if let err = store.connectionError, store.dashboard == nil {
                ContentUnavailableView {
                    Label("ResellOS server unreachable", systemImage: "wifi.exclamationmark")
                } description: {
                    Text(err)
                } actions: {
                    Button("Reconnect") {
                        Task { await store.loadAll() }
                    }
                    .buttonStyle(.borderedProminent)
                }
            } else {
                TabView(selection: $store.selectedTab) {
                    DashboardView(store: store)
                        .tabItem { Label("Overview", systemImage: "chart.bar.fill") }
                        .tag(MainTab.dashboard)

                    InventoryView(store: store)
                        .tabItem { Label("Inventory", systemImage: "tshirt.fill") }
                        .tag(MainTab.inventory)

                    BuyAdvisorView(store: store)
                        .tabItem { Label("Advisor", systemImage: "safari.fill") }
                        .tag(MainTab.advisor)

                    ShipmentsView(store: store)
                        .tabItem { Label("Parcels", systemImage: "shippingbox.fill") }
                        .tag(MainTab.shipments)

                    MoreView(store: store)
                        .tabItem { Label("More", systemImage: "ellipsis.circle.fill") }
                        .tag(MainTab.more)
                }
                .sensoryFeedback(.selection, trigger: store.selectedTab)
            }

            if let toast = store.toastMessage {
                HStack(spacing: 8) {
                    Image(systemName: store.toastIsError ? "exclamationmark.triangle.fill" : "checkmark.circle.fill")
                        .foregroundStyle(store.toastIsError ? Theme.red : Theme.green)
                    Text(toast)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(.white)
                        .lineLimit(2)
                }
                .padding(.horizontal, 16)
                .padding(.vertical, 11)
                .background(.ultraThinMaterial, in: Capsule())
                .overlay(
                    Capsule().stroke((store.toastIsError ? Theme.red : Theme.green).opacity(0.45), lineWidth: 1)
                )
                .shadow(color: .black.opacity(0.45), radius: 12, y: 4)
                .padding(.top, 8)
                .padding(.horizontal, 16)
                .transition(.move(edge: .top).combined(with: .opacity))
                .zIndex(99)
            }
        }
        .sheet(item: $store.pendingSoldItem) { item in
            MarkSoldSheet(item: item, store: store)
        }
        .task {
            await store.loadAll()
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active, !store.isInitialLoading {
                Task { await store.loadAll(silent: true) }
            }
        }
    }
}
