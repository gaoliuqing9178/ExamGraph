# TRACK-02 Round 4 独立人工复核盲评材料（空白只读参考，不含任何旧标注或诊断）

> **独立性硬要求（`qa_template.md §3.5`、`docs/annotation-guide.md §8`）**：
> - 复核者 A 与复核者 B 须**完全独立**填写各自空白 CSV 并签署声明，期间严禁交流或参考对方结果。
> - **完成并锁定提交前，严禁打开**：`data/presets/tcpip-routing-2026/graph.json`、`data/fixtures/annotation/track02-round3-arbitration.json`、`data/fixtures/annotation/track02-round4-arbitrator-guide.md`、`.tmp/workflow/track02-r4-supplement/`、任何 QA 报告或诊断文档。
> - 本文件仅包含 4 对待评候选节点的原始定义摘要与真实 `parsePptx` 抽取的 23 页幻灯片原文及 `blockId`。

## 1. 判定规则（A/B 统一适用）

逐对独立判断「前置节点 → 目标节点」的先修关系，并在 CSV 中逐列填写 `exists`、`direction`、`type`、`evidencePage`、`evidenceBlockIds`、`slideQuote`、`rationale`：

| 字段 | 允许取值 / 填写要求 |
| --- | --- |
| `exists` | `true`（构成先修关系，即 `hard` 或 `soft`）/ `false`（不构成先修关系，即 `related` 或 `none`） |
| `direction` | `forward`（`prereqNodeId -> targetNodeId`）/ `reverse`（方向应反过来）/ `none`（无方向性） |
| `type` | `hard` / `soft` / `related` / `none` |
| `evidencePage` | 支撑判定的最直接幻灯片页码（整数，如 `53`）；若 `none` 可填目标主讲页码 |
| `evidenceBlockIds` | 来自下方原文的真实 `blockId`，多块用 `;` 分隔（如 `sp38;note!sp3`） |
| `slideQuote` | 对应 `evidenceBlockIds` 的逐字原文摘录（勿改写） |
| `rationale` | 说明判定依据（如适用，请同时简述是否满足「核心讲解出发点」及「典型题调用」两条检验） |

类型定义（沿用 `TRACK-02` Round 1/3 口径；如与 `docs/annotation-guide.md §3`「典型题检验」理解存在差异，请在 `rationale` 中明示）：

- **`hard`**：目标的核心讲解直接以前置的定义、记法、字段、规则或步骤为出发点，课程顺序上前置是必要铺垫。
- **`soft`**：目标可自成体系地理解，前置仅提供背景、动机或在示例中复用，属有益但非必要的上下文。
- **`related`**：两者并列、对比或主题相关，不构成先修关系（图谱中不建先修边；`exists=false`）。
- **`none`**：无实质关系（`exists=false`）。

> 说明：复核者仅基于下方节点摘要与原始幻灯片独立判断；若认为需核对完整课件上下文，请直接查阅 `data/presets/tcpip-routing-2026/source/TCPIP_Concepts_and_IP_Routing_2026_enUS.pptx`（严禁查阅 `graph.json` 或旧标注文件）。

## 2. 四对待评候选边

### r4-01: `n-admin-distance` → `n-redistribution`
- 前置节点：`n-admin-distance` — **Administrative distance** (`ch5-routing-protocols`, pages `109–109`)
  - 摘要：Administrative distance ranks route sources when multiple protocols offer a route; lower distance is preferred.
- 目标节点：`n-redistribution` — **Route redistribution** (`ch5-routing-protocols`, pages `115–117`)
  - 摘要：Route redistribution exchanges routes between routing domains; it requires metric translation and can create loops or suboptimal paths.
- 相关原始页：Slide `109`、`115`、`116`、`117`。

### r4-02: `n-ipv6-addressing` → `n-multicast-basics`
- 前置节点：`n-ipv6-addressing` — **IPv6 addressing** (`ch7-ipv6`, pages `151–152`)
  - 摘要：IPv6 addresses are 128 bits and come in unicast, multicast, and anycast types; scopes include link-local and global.
- 目标节点：`n-multicast-basics` — **IP multicast basics** (`ch8-multicast-mpls`, pages `159–161`)
  - 摘要：Multicast sends one copy to a group; IPv4 multicast addresses fall in 224.0.0.0/4 and map to MAC addresses 01-00-5E-xx-xx-xx.
- 相关原始页：Slide `151`、`152`、`159`、`160`、`161`。

### r4-03: `n-ipv4-header` → `n-demux`
- 前置节点：`n-ipv4-header` — **IPv4 datagram header** (`ch2-tcpip-addressing`, pages `50–50`)
  - 摘要：The IPv4 header is normally 20 bytes and carries version, IHL, DSCP/ECN, total length, identification, flags, fragment offset, TTL, protocol, checksum, source, and destination.
- 目标节点：`n-demux` — **Three-level demultiplexing** (`ch2-tcpip-addressing`, pages `53–53`)
  - 摘要：A receiving host demultiplexes a frame at three levels: Ethernet frame by MAC, IP packet by protocol number, and transport segment by port number.
- 相关原始页：Slide `50`、`53`。

### r4-04: `n-encapsulation` → `n-arp`
- 前置节点：`n-encapsulation` — **Encapsulation and addressing** (`ch1-general-routing`, pages `18–20`)
  - 摘要：An IP packet is encapsulated in an Ethernet frame; the MAC address is local to the link while the IP address is end-to-end, so each hop rewrites the frame header.
- 目标节点：`n-arp` — **Address Resolution Protocol** (`ch3-ip-behavior`, pages `76–84`)
  - 摘要：ARP resolves an IPv4 address to a MAC address on the local link using a broadcast request and a unicast reply; the result is cached.
- 相关原始页：Slide `18`、`19`、`20`、`76`–`84`。

## 3. 对应 23 页原始幻灯片抽取块（含真实 `blockId`）

### Slide 18
- `sp2` [text/title/order=0] Addressing: network layer versus data link layer
- `sp5` [text/body/order=1] Data-link address (MAC)
- `sp8` [text/body/order=2] Network address (IP)
- `sp6` [text/body/order=3] 48 bits (EUI-48): 24-bit manufacturer OUI + 24-bit serial \n Flat: says nothing about where the interface is in the internetwork \n Scope: valid only within the link (broadcast domain) \n Example (RFC 9542 documentation range): 00-00-5E-00-53-1A
- `sp9` [text/body/order=4] Logical and hierarchical: network (prefix) + node (host) \n Scope: unique across the whole internetwork (the Internet, when public) \n Assigned by the administrator, DHCP (IPv4/IPv6) or SLAAC (IPv6) \n Examples: 172.16.20.10/24 (IPv4), 2001:db8:20::10/64 (IPv6)
- `sp10` [text/body/order=5] General structure of a network-layer address
- `sp11` [text/body/order=6] Network (prefix): which link?
- `sp12` [text/body/order=7] Node (host): which interface on the link?
- `sp13` [text/body/order=8] IPv4: 172.16.20 | .10      IPv6: 2001:db8:20:: | :10      (the boundary is set by the mask or the prefix length)
- `sp14` [text/body/order=9] In 1999 every routable protocol had its own scheme (IPX: 32-bit network + node = MAC; AppleTalk: 16-bit network + 8-bit node). Today, only IPv4 and IPv6.
- `note!sp3` [note/note/order=-1] Two address spaces coexist in every internetwork: the data-link address (MAC, 48 bits on Ethernet and Wi-Fi), which identifies the interface within a link and comes burned in by the manufacturer (or is locally assigned), and the network address (IP), logical and hierarchical, which identifies the system across the whole internetwork and is assigned by the administrator or by DHCP/SLAAC. \n  \n The network address has two components: the network part (prefix), which the router uses to decide the next hop, and the node (host) part, which identifies the interface within that network. The mapping between the two spaces is done by ARP (IPv4) or Neighbor Discovery (IPv6).

### Slide 19
- `sp2` [text/title/order=0] Packet transmission: down the stack
- `sp8` [text/body/order=1] Sender
- `sp13` [text/body/order=2] Receiver
- `sp4` [text/body/order=3] Transport
- `sp14` [text/body/order=4] Data unit at each layer (PDU)
- `sp9` [text/body/order=5] Transport
- `sp17` [text/body/order=6] Segment
- `sp15` [text/body/order=7] TCP/UDP header
- `sp16` [text/body/order=8] Data
- `sp5` [text/body/order=9] Network
- `sp10` [text/body/order=10] Network
- `sp6` [text/body/order=11] Data link (MAC)
- `sp21` [text/body/order=12] Packet
- `sp18` [text/body/order=13] IP header
- `sp19` [text/body/order=14] TCP/UDP header
- `sp20` [text/body/order=15] Data
- `sp11` [text/body/order=16] Data link (MAC)
- `sp7` [text/body/order=17] Physical
- `sp27` [text/body/order=18] Frame
- `sp22` [text/body/order=19] Ethernet hdr
- `sp23` [text/body/order=20] IP header
- `sp24` [text/body/order=21] TCP/UDP header
- `sp25` [text/body/order=22] Data
- `sp12` [text/body/order=23] Physical
- `sp26` [text/body/order=24] FCS
- `sp29` [text/body/order=25] bits on the physical medium
- `sp30` [text/body/order=26] Each layer adds its header on the way out and removes it on the way in (encapsulation) \n The frame's EtherType (0x0800 IPv4, 0x86DD IPv6, 0x0806 ARP) identifies the network protocol \n Legacy: the IEEE 802.3 format with LLC/SNAP (LLC-PDU) was common in 1999; today IP over Ethernet uses Ethernet II; Wi-Fi still uses LLC/SNAP
- `note!sp3` [note/note/order=-1] Follow the diagram top to bottom on the sender and bottom to top on the receiver: the transport layer hands a segment to the network layer, which adds the IP header and forms the packet (datagram); the data-link layer encapsulates the packet in a frame with a header (MACs and EtherType) and a trailer (FCS); the physical layer transmits the bits. \n  \n In the original Ethernet and in IEEE 802.3 with LLC/SNAP there was an LLC sublayer between the network and MAC layers (the 1999 slide showed LLC-PDU and MAC-PDU). Today practically all IP over Ethernet uses the Ethernet II (DIX) format with an EtherType field (0x0800 for IPv4, 0x86DD for IPv6), without LLC; the LLC sublayer survives in Wi-Fi (802.11 uses LLC/SNAP).

### Slide 20
- `sp2` [text/title/order=0] Encapsulation: an IPv4 packet inside an Ethernet frame
- `sp4` [text/body/order=1] Ethernet II frame (IEEE 802.3 with EtherType)
- `sp5` [text/body/order=2] Preamble \n 7 B
- `sp6` [text/body/order=3] SFD \n 1 B
- `sp7` [text/body/order=4] Destination MAC \n 6 B
- `sp8` [text/body/order=5] Source MAC \n 6 B
- `sp9` [text/body/order=6] EtherType \n 2 B (0x0800)
- `sp10` [text/body/order=7] Data: IP packet \n 46 to 1,500 B
- `sp11` [text/body/order=8] FCS \n 4 B
- `sp14` [text/body/order=9] IPv4 packet (datagram), RFC 791
- `sp15` [text/body/order=10] bit 0
- `sp16` [text/body/order=11] bit 31
- `sp17` [text/body/order=12] Version
- `sp18` [text/body/order=13] IHL
- `sp19` [text/body/order=14] DSCP
- `sp20` [text/body/order=15] ECN
- `sp21` [text/body/order=16] Total length
- `sp22` [text/body/order=17] Identification
- `sp23` [text/body/order=18] Flags
- `sp24` [text/body/order=19] Fragment offset
- `sp25` [text/body/order=20] Time to live (TTL)
- `sp26` [text/body/order=21] Protocol
- `sp27` [text/body/order=22] Header checksum
- `sp28` [text/body/order=23] Source IP address
- `sp29` [text/body/order=24] Destination IP address
- `sp30` [text/body/order=25] Options (rare)
- `sp31` [text/body/order=26] Padding
- `sp32` [text/body/order=27] Transport-layer data (TCP/UDP segment), up to 65,515 bytes
- `sp33` [text/body/order=28] Minimum IPv4 header: 20 bytes (IHL = 5). Ethernet MTU of 1,500 bytes: larger packets are fragmented (IPv4) or dropped with ICMP 'Packet Too Big' (IPv6).
- `note!sp3` [note/note/order=-1] The Ethernet II frame carries: preamble (7 bytes) and start frame delimiter (SFD, 1 byte), destination MAC, source MAC, EtherType (2 bytes) and a data field of 46 to 1,500 bytes, followed by the FCS (CRC-32). Inside the data field goes the IP packet: a 20-byte header (without options) and a payload of up to 65,535 bytes in total, which forces fragmentation whenever the packet exceeds the 1,500-byte MTU. \n  \n The IPv4 header is detailed in Module 2. Note already that the Type of Service (ToS) field of the original slide was redefined as DSCP + ECN (RFC 2474 and RFC 3168).

### Slide 50
- `sp2` [text/title/order=0] The IPv4 datagram in detail
- `sp4` [text/body/order=1] bit 0
- `sp5` [text/body/order=2] bit 31
- `sp51!r1c1` [table/body/order=3] Field
- `sp51!r2c1` [table/body/order=4] IHL
- `sp51!r1c2` [table/body/order=5] Note
- `sp51!r2c2` [table/body/order=6] 32-bit words; 5 = 20 bytes (no options)
- `sp6` [text/body/order=7] Version \n 4
- `sp7` [text/body/order=8] IHL \n 4
- `sp8` [text/body/order=9] DSCP \n 6
- `sp9` [text/body/order=10] ECN \n 2
- `sp10` [text/body/order=11] Total length \n 16
- `sp51!r3c1` [table/body/order=12] DSCP / ECN
- `sp51!r4c1` [table/body/order=13] Flags
- `sp51!r5c1` [table/body/order=14] TTL
- `sp51!r6c1` [table/body/order=15] Protocol
- `sp51!r7c1` [table/body/order=16] Checksum
- `sp51!r3c2` [table/body/order=17] Former ToS; QoS (RFC 2474) and congestion (RFC 3168)
- `sp51!r4c2` [table/body/order=18] bit 1 DF (don't fragment), bit 2 MF (more fragments)
- `sp51!r5c2` [table/body/order=19] Remaining hops; 0 → drop + ICMP; traceroute
- `sp51!r6c2` [table/body/order=20] 6 TCP, 17 UDP, 1 ICMP, 89 OSPF...
- `sp51!r7c2` [table/body/order=21] Header only; recomputed at every hop (TTL changes)
- `sp11` [text/body/order=22] Identification \n 16
- `sp12` [text/body/order=23] Flags \n 3
- `sp13` [text/body/order=24] Fragment offset \n 13
- `sp51!r8c1` [table/body/order=25] Options
- `sp51!r8c2` [table/body/order=26] Rare; many networks drop packets with options
- `sp14` [text/body/order=27] TTL \n 8
- `sp15` [text/body/order=28] Protocol \n 8
- `sp16` [text/body/order=29] Header checksum \n 16
- `sp17` [text/body/order=30] Source address (32)
- `sp18` [text/body/order=31] Destination address (32)
- `sp19` [text/body/order=32] Options (0 to 40 bytes) + padding
- `sp21` [text/body/order=33] Fragmentation: a packet larger than the MTU of the egress link is split by the router (IPv4) using Identification, MF and Offset; with DF set, it is dropped with ICMP 'Fragmentation Needed', the basis of Path MTU Discovery (RFC 1191). In IPv6 only the source fragments.
- `note!sp3` [note/note/order=-1] Walk through the fields: Version (4); IHL, header length in 32-bit words (5 = 20 bytes, up to 15 = 60 bytes with options); DSCP and ECN, the former 'Type of Service' (RFC 2474 and RFC 3168), used for QoS and congestion notification; Total Length in bytes (maximum 65,535); Identification, Flags (DF: don't fragment; MF: more fragments) and Offset, used in fragmentation; TTL, decremented by every router and which, on reaching zero, causes a drop and an ICMP Time Exceeded (the basis of traceroute); Protocol, which identifies the payload (next slide); Checksum, of the header only; source and destination addresses; options (rare and frequently blocked). \n  \n Practical note: fragmentation is avoided with Path MTU Discovery (RFC 1191) by setting DF; in IPv6 routers never fragment.

### Slide 53
- `sp2` [text/title/order=0] Receiving a frame: demultiplexing at three levels
- `sp31` [text/body/order=1] Application (process / socket)
- `sp25` [text/body/order=2] SSH \n TCP 22
- `sp26` [text/body/order=3] HTTPS \n TCP 443
- `sp24` [text/body/order=4] Transport: destination port
- `sp27` [text/body/order=5] DNS \n UDP 53
- `sp28` [text/body/order=6] NTP \n UDP 123
- `sp23` [text/body/order=7] 6 = TCP
- `sp16` [text/body/order=8] ICMP (1)
- `sp17` [text/body/order=9] OSPF (89)
- `sp15` [text/body/order=10] Internet: Protocol field
- `sp18` [text/body/order=11] UDP (17)
- `sp19` [text/body/order=12] ESP (50)
- `sp14` [text/body/order=13] 0x0800 = IPv4
- `sp7` [text/body/order=14] ARP \n 0x0806
- `sp8` [text/body/order=15] IPv6 \n 0x86DD
- `sp6` [text/body/order=16] Data link: EtherType
- `sp9` [text/body/order=17] 802.1Q \n 0x8100
- `sp10` [text/body/order=18] MPLS \n 0x8847
- `sp4` [text/body/order=19] Ethernet frame (FCS ok, destination MAC = mine or broadcast/multicast)
- `note!sp3` [note/note/order=-1] Follow the frame from the bottom up: (1) the interface checks the FCS and the destination MAC (its own, broadcast or a subscribed multicast) and uses the EtherType to hand the payload to the right protocol (0x0800 IPv4, 0x86DD IPv6, 0x0806 ARP, 0x8100 802.1Q, 0x8847 MPLS); (2) the IP layer validates the header and uses the Protocol field to deliver to TCP, UDP, ICMP, etc.; (3) the transport uses the destination port to deliver to the right application (DNS on 53, SSH on 22). In 1999 the Type/SNAP ID field played the EtherType role; the original diagram showed Telnet 23, FTP 21, DNS 53 and TFTP 69.

### Slide 76
- `sp2` [text/title/order=0] Address resolution: ARP (RFC 826)
- `sp4` [text/body/order=1] Direct transmission or via the gateway, communication on the link is always MAC to MAC \n The source must resolve the MAC of the destination or of the next hop before transmitting \n ARP (RFC 826): a broadcast question 'who has IP X?'; the owner replies in unicast with its MAC \n Every host keeps an ARP cache with the IP → MAC mappings (entries expire: Linux revalidates after ≈ 30 s; Cisco IOS 4 h) \n Encapsulated directly in Ethernet (0x0806), never crosses routers; in IPv6 it is replaced by Neighbor Discovery (ND)
- `sp77!r1c1` [table/body/order=2] IP
- `sp77!r2c1` [table/body/order=3] 172.16.10.200
- `sp19` [text/body/order=4] ARP cache of A after the exchange (arp -a / ip neigh)
- `sp7` [text/body/order=5] 172.16.10.1
- `sp5` [text/body/order=6] A
- `sp15` [text/body/order=7] 1. ARP Request (broadcast)
- `sp17` [text/body/order=8] 2. ARP Reply (unicast)
- `sp77!r1c2` [table/body/order=9] MAC
- `sp77!r2c2` [table/body/order=10] 00-00-5E-00-53-0B
- `sp10` [text/body/order=11] 172.16.10.200
- `sp8` [text/body/order=12] B
- `sp77!r1c3` [table/body/order=13] Age
- `sp77!r2c3` [table/body/order=14] 0 s
- `note!sp3` [note/note/order=-1] Whether the destination is direct or the gateway, transmission on the link is always MAC to MAC. The source must resolve the MAC corresponding to the chosen IP before transmitting. IP uses ARP (Address Resolution Protocol, RFC 826, 1982) to obtain the IP → MAC mapping: it sends a question in broadcast ('who has IP X?') and the owner answers in unicast with its MAC. Every host keeps an ARP cache with the learned mappings, so it does not have to ask for every packet. \n  \n ARP is encapsulated directly in Ethernet (EtherType 0x0806), not in IP, and only works within the link: routers do not forward ARP. In IPv6 the role belongs to Neighbor Discovery (ND, RFC 4861), using ICMPv6 and multicast.

### Slide 77
- `sp2` [text/title/order=0] ARP, local host example (1 of 6): the scenario
- `sp6` [text/body/order=1] 172.16.10.1 /24 \n 00-00-5E-00-53-0A
- `sp16` [text/body/order=2] another station
- `sp9` [text/body/order=3] 172.16.10.200 /24 \n 00-00-5E-00-53-0B
- `sp4` [text/body/order=4] A
- `sp14` [text/body/order=5] C
- `sp7` [text/body/order=6] B
- `sp11` [text/body/order=7] Ethernet link: subnet 172.16.10.0/24
- `sp18` [text/body/order=8] Host A has yet to communicate with host B \n A wants to open an SSH session (TCP 22) to B \n A's TCP/IP stack applies the route determination logic: is B local or remote?
- `note!sp3` [note/note/order=-1] Host A (172.16.10.1/24) has never communicated with host B (172.16.10.200/24) and wants to open an SSH session to it. (The original used Telnet; SSH is the modern equivalent.) A's TCP/IP stack runs the route determination logic to find out whether B is local or remote. Point out that, from ARP's point of view, the application hardly matters: the process is the same for any IP packet.

### Slide 78
- `sp2` [text/title/order=0] ARP, local host example (2 of 6): B is local; empty cache
- `sp6` [text/body/order=1] 172.16.10.1 /24 \n 00-00-5E-00-53-0A
- `sp16` [text/body/order=2] another station
- `sp9` [text/body/order=3] 172.16.10.200 /24 \n 00-00-5E-00-53-0B
- `sp4` [text/body/order=4] A
- `sp14` [text/body/order=5] C
- `sp7` [text/body/order=6] B
- `sp11` [text/body/order=7] Ethernet link: subnet 172.16.10.0/24
- `sp19` [text/body/order=8] Route determination
- `sp22` [text/body/order=9] ARP cache of A
- `sp20` [text/body/order=10] 172.16.10.200 AND /24 = 172.16.10.0 \n 172.16.10.1 AND /24 = 172.16.10.0 \n Equal → B is local
- `sp23` [text/body/order=11] Looks up 172.16.10.200 → not found \n A must send an ARP Request \n The SSH packet waits in the queue until the reply
- `note!sp3` [note/note/order=-1] The AND of the destination IP and of the source IP with A's mask gives the same result, 172.16.10.0: B is local. A looks in its ARP cache for the mapping of 172.16.10.200, but the cache is empty (or the entry expired). A needs to ask the network.

### Slide 79
- `sp2` [text/title/order=0] ARP, local host (3 of 6): ARP Request in broadcast
- `sp19` [text/body/order=1] ARP Request: broadcast FF-FF-FF-FF-FF-FF (everyone receives it)
- `sp6` [text/body/order=2] 172.16.10.1 /24 \n 00-00-5E-00-53-0A
- `sp16` [text/body/order=3] another station
- `sp9` [text/body/order=4] 172.16.10.200 /24 \n 00-00-5E-00-53-0B
- `sp4` [text/body/order=5] A
- `sp14` [text/body/order=6] C
- `sp7` [text/body/order=7] B
- `sp11` [text/body/order=8] Ethernet link: subnet 172.16.10.0/24
- `sp20` [text/body/order=9] A sends an ARP Request in a broadcast Ethernet frame (FF-FF-FF-FF-FF-FF, EtherType 0x0806) \n Every station on the link receives the frame and examines the request (including C) \n Question: 'who has 172.16.10.200? reply to 172.16.10.1 (00-00-5E-00-53-0A)'
- `note!sp3` [note/note/order=-1] A transmits an ARP Request encapsulated in an Ethernet frame with a broadcast destination (FF-FF-FF-FF-FF-FF) and EtherType 0x0806. Every station on the link (on the VLAN) receives the frame and hands its contents to the ARP software, which compares the 'target IP' with its own. On a VLAN with hundreds of hosts, every ARP Request interrupts all of them: that is why large broadcast domains cost CPU on every station.

### Slide 80
- `sp2` [text/title/order=0] The ARP Request packet
- `sp4` [text/body/order=1] ARP packet (RFC 826), operation = 1 (Request)
- `sp14` [text/body/order=2] Ethernet frame that carries it
- `sp5` [text/body/order=3] Hardware type = 1 (Ethernet)
- `sp7` [text/body/order=4] HLEN = 6
- `sp8` [text/body/order=5] PLEN = 4
- `sp6` [text/body/order=6] Protocol type = 0x0800 (IPv4)
- `sp9` [text/body/order=7] Operation = 1 (Request)
- `sp15` [text/body/order=8] Destination \n FF-FF-FF-FF-FF-FF
- `sp16` [text/body/order=9] Source \n 00-00-5E-00-53-0A
- `sp17` [text/body/order=10] Type \n 0x0806
- `sp18` [text/body/order=11] ARP (28 B) + padding (18 B)
- `sp19` [text/body/order=12] FCS
- `sp10` [text/body/order=13] Sender MAC (A): 00-00-5E-00-53-0A
- `sp11` [text/body/order=14] Sender IP (A): 172.16.10.1
- `sp21` [text/body/order=15] Notes
- `sp12` [text/body/order=16] Target MAC: 00-00-00-00-00-00 (unknown)
- `sp13` [text/body/order=17] Target IP (B): 172.16.10.200
- `sp22` [text/body/order=18] The target MAC is zeroed: it is exactly what we want to discover \n The hardware and protocol fields allow ARP for other pairs (e.g., Token Ring/IPX in 1999); today only Ethernet/Wi-Fi + IPv4 \n Whoever receives the request also learns the sender's IP/MAC pair (many stacks cache it) \n Wireshark capture: filter 'arp'
- `note!sp3` [note/note/order=-1] ARP format (28 bytes for Ethernet/IPv4): hardware type (1 = Ethernet), protocol type (0x0800 = IPv4), hardware address length (6) and protocol address length (4), operation (1 = request, 2 = reply), sender MAC and IP, target MAC and IP. In the request, the target MAC is unknown (filled with zeros). The Ethernet frame carrying it has a broadcast destination, source = A's MAC and EtherType 0x0806; the data field is padded up to 46 bytes.

### Slide 81
- `sp2` [text/title/order=0] ARP, local host example (4 of 6): B processes the request
- `sp6` [text/body/order=1] 172.16.10.1 /24 \n 00-00-5E-00-53-0A
- `sp16` [text/body/order=2] another station
- `sp9` [text/body/order=3] 172.16.10.200 /24 \n 00-00-5E-00-53-0B
- `sp4` [text/body/order=4] A
- `sp14` [text/body/order=5] C
- `sp7` [text/body/order=6] B
- `sp11` [text/body/order=7] Ethernet link: subnet 172.16.10.0/24
- `sp18` [text/body/order=8] 1
- `sp19` [text/body/order=9] Delivery to ARP \n B's MAC layer forwards the ARP Request to the ARP software in B's IP stack (EtherType 0x0806).
- `sp20` [text/body/order=10] 2
- `sp21` [text/body/order=11] Recognition \n B's ARP recognizes the target IP, 172.16.10.200, as its own; the other stations (C) discard the request.
- `sp22` [text/body/order=12] 3
- `sp23` [text/body/order=13] Reply \n B's ARP process formulates an ARP Reply and hands it to the MAC layer for unicast transmission to A.
- `note!sp3` [note/note/order=-1] B's MAC layer hands the ARP Request to the ARP software in B's IP stack. ARP recognizes the target IP (172.16.10.200) as its own. The other stations (C) silently discard the request, because the target IP is not theirs. B then builds an ARP Reply and hands it to the MAC layer for transmission. Many implementations take the opportunity to record A's IP/MAC pair in B's cache, since they will probably answer A right away.

### Slide 82
- `sp2` [text/title/order=0] ARP, local host example (5 of 6): ARP Reply in unicast
- `sp19` [text/body/order=1] ARP Reply: unicast to 00-00-5E-00-53-0A
- `sp6` [text/body/order=2] 172.16.10.1 /24 \n 00-00-5E-00-53-0A
- `sp16` [text/body/order=3] another station
- `sp9` [text/body/order=4] 172.16.10.200 /24 \n 00-00-5E-00-53-0B
- `sp4` [text/body/order=5] A
- `sp14` [text/body/order=6] C
- `sp7` [text/body/order=7] B
- `sp11` [text/body/order=8] Ethernet link: subnet 172.16.10.0/24
- `sp20` [text/body/order=9] B's ARP sends the ARP Reply to A, providing B's MAC (00-00-5E-00-53-0B) \n The reply is unicast: a frame from MAC B to MAC A; the other stations do not see it \n B normally stores A's IP/MAC pair in its own cache (learned from the request)
- `note!sp3` [note/note/order=-1] B's ARP software sends the reply to A, providing B's MAC. The reply is unicast: an Ethernet frame from MAC B to MAC A (B learned A's MAC from the request itself). Depending on the stack, B also stores A's mapping in its ARP cache, avoiding an ARP Request in the reverse direction when answering the SSH session.

### Slide 83
- `sp2` [text/title/order=0] The ARP Reply packet
- `sp4` [text/body/order=1] ARP packet (RFC 826), operation = 2 (Reply)
- `sp14` [text/body/order=2] Ethernet frame that carries it
- `sp5` [text/body/order=3] Hardware type = 1 (Ethernet)
- `sp7` [text/body/order=4] HLEN = 6
- `sp8` [text/body/order=5] PLEN = 4
- `sp6` [text/body/order=6] Protocol type = 0x0800 (IPv4)
- `sp9` [text/body/order=7] Operation = 2 (Reply)
- `sp15` [text/body/order=8] Destination \n 00-00-5E-00-53-0A
- `sp16` [text/body/order=9] Source \n 00-00-5E-00-53-0B
- `sp17` [text/body/order=10] Type \n 0x0806
- `sp18` [text/body/order=11] ARP (28 B) + padding
- `sp19` [text/body/order=12] FCS
- `sp10` [text/body/order=13] Sender MAC (B): 00-00-5E-00-53-0B
- `sp11` [text/body/order=14] Sender IP (B): 172.16.10.200
- `sp84!r1c1` [table/body/order=15] IP
- `sp84!r1c2` [table/body/order=16] MAC
- `sp84!r1c3` [table/body/order=17] Type
- `sp12` [text/body/order=18] Target MAC (A): 00-00-5E-00-53-0A
- `sp21` [text/body/order=19] ARP cache of A after receiving the reply
- `sp84!r2c1` [table/body/order=20] 172.16.10.200
- `sp84!r2c2` [table/body/order=21] 00-00-5E-00-53-0B
- `sp84!r2c3` [table/body/order=22] dynamic
- `sp13` [text/body/order=23] Target IP (A): 172.16.10.1
- `sp23` [text/body/order=24] Security
- `sp24` [text/body/order=25] ARP authenticates nothing: any station can answer for any IP (ARP spoofing / poisoning) \n Defenses: Dynamic ARP Inspection + DHCP snooping on the switches, static entries on critical hosts
- `note!sp3` [note/note/order=-1] In the reply, the operation is 2 and the sender and target fields are filled with B's data (sender) and A's data (target). The Ethernet frame is unicast: destination = A's MAC, source = B's MAC, EtherType 0x0806. On receiving it, A installs the entry 172.16.10.200 → 00-00-5E-00-53-0B in its cache.

### Slide 84
- `sp2` [text/title/order=0] ARP, local host example (6 of 6): communication proceeds
- `sp19` [text/body/order=1] SSH: frame to 00-00-5E-00-53-0B
- `sp6` [text/body/order=2] 172.16.10.1 /24 \n 00-00-5E-00-53-0A
- `sp16` [text/body/order=3] another station
- `sp9` [text/body/order=4] 172.16.10.200 /24 \n 00-00-5E-00-53-0B
- `sp4` [text/body/order=5] A
- `sp14` [text/body/order=6] C
- `sp7` [text/body/order=7] B
- `sp11` [text/body/order=8] Ethernet link: subnet 172.16.10.0/24
- `sp20` [text/body/order=9] A installs the entry 172.16.10.200 → 00-00-5E-00-53-0B in its ARP cache \n A's stack now has destination IP and MAC: the queued SSH segment is transmitted \n Subsequent packets use the cache (no new ARP) until the entry expires or is invalidated
- `note!sp3` [note/note/order=-1] On receiving the ARP Reply, A's ARP process installs B's entry in the cache. A's stack now has everything it needs: the destination IP (network layer) and the destination MAC (data link layer). The SSH segment that was queued is encapsulated and transmitted; the next packets use the cache, with no new ARP, until the entry expires.

### Slide 109
- `sp2` [text/title/order=0] Administrative distance: choosing among route sources
- `sp110!r1c1` [table/body/order=1] Route source
- `sp110!r1c2` [table/body/order=2] AD (Cisco)
- `sp110!r2c1` [table/body/order=3] Connected interface
- `sp110!r2c2` [table/body/order=4] 0
- `sp110!r3c1` [table/body/order=5] Static route
- `sp110!r3c2` [table/body/order=6] 1
- `sp110!r4c1` [table/body/order=7] EIGRP summary
- `sp110!r5c1` [table/body/order=8] External BGP (eBGP)
- `sp110!r6c1` [table/body/order=9] Internal EIGRP
- `sp110!r7c1` [table/body/order=10] IGRP
- `sp110!r8c1` [table/body/order=11] OSPF
- `sp110!r4c2` [table/body/order=12] 5
- `sp110!r5c2` [table/body/order=13] 20
- `sp110!r6c2` [table/body/order=14] 90
- `sp110!r7c2` [table/body/order=15] 100 (legacy)
- `sp110!r8c2` [table/body/order=16] 110
- `sp6` [text/body/order=17] Selection rule
- `sp110!r9c1` [table/body/order=18] IS-IS
- `sp110!r9c2` [table/body/order=19] 115
- `sp110!r10c1` [table/body/order=20] RIP
- `sp110!r11c1` [table/body/order=21] EGP
- `sp110!r12c1` [table/body/order=22] External EIGRP
- `sp110!r13c1` [table/body/order=23] Internal BGP (iBGP)
- `sp110!r14c1` [table/body/order=24] Unknown / unusable
- `sp110!r10c2` [table/body/order=25] 120
- `sp110!r11c2` [table/body/order=26] 140 (legacy)
- `sp110!r12c2` [table/body/order=27] 170
- `sp110!r13c2` [table/body/order=28] 200
- `sp110!r14c2` [table/body/order=29] 255
- `sp7` [text/body/order=30] 1st: longest prefix (always wins, regardless of source) \n 2nd: among equal routes, the lowest AD enters the table \n 3rd: among routes from the same source, the lowest metric; tie → ECMP
- `sp9` [text/body/order=31] Practical use: floating static
- `sp10` [text/body/order=32] ip route 0.0.0.0 0.0.0.0 203.0.113.1 250 \n Only installed if the BGP-learned default route (AD 20) disappears: automatic backup \n Junos uses 'preference' with its own scale; the concept is the same
- `note!sp3` [note/note/order=-1] New slide. When the same prefix is learned from different sources (static, OSPF, EIGRP, BGP...), the metrics are not comparable (hops versus cost versus bandwidth). The router uses administrative distance (AD): a trustworthiness value per source; the lowest wins and only that route goes into the routing table. The metric only breaks ties among routes from the same source. The values in the table are Cisco's defaults and widely copied; Junos uses 'route preference' with a different scale (direct 0, static 5, OSPF 10, IS-IS 15/18, RIP 100, OSPF external 150, BGP 170). \n  \n AD is also the tool for floating static routes (backup): a static route with AD 250 only enters the table if the dynamic route disappears.

### Slide 115
- `sp2` [text/title/order=0] Route redistribution (1 of 3): two routing domains
- `sp5` [text/body/order=1] RIP domain
- `sp7` [text/body/order=2] EIGRP domain
- `sp23` [text/body/order=3] A
- `sp8` [text/body/order=4] R1
- `sp15` [text/body/order=5] B
- `sp9` [text/body/order=6] R2
- `sp17` [text/body/order=7] C
- `sp13` [text/body/order=8] R3
- `sp10` [text/body/order=9] R3
- `sp19` [text/body/order=10] D
- `sp11` [text/body/order=11] R4
- `sp21` [text/body/order=12] E
- `sp12` [text/body/order=13] R5
- `sp26` [text/body/order=14] F
- `sp27` [text/body/order=15] R3: boundary (both)
- `sp28` [text/body/order=16] Table of R1 (RIP)
- `sp30` [text/body/order=17] Table of R3 (RIP + EIGRP)
- `sp32` [text/body/order=18] Table of R5 (EIGRP)
- `sp116!r1c1` [table/body/order=19] Net
- `sp116!r1c2` [table/body/order=20] Source
- `sp116!r1c3` [table/body/order=21] Metric
- `sp231!r1c1` [table/body/order=22] Net
- `sp231!r1c2` [table/body/order=23] Source
- `sp231!r1c3` [table/body/order=24] Metric
- `sp346!r1c1` [table/body/order=25] Net
- `sp346!r1c2` [table/body/order=26] Source
- `sp346!r1c3` [table/body/order=27] Metric
- `sp116!r2c1` [table/body/order=28] A
- `sp116!r2c2` [table/body/order=29] C
- `sp116!r2c3` [table/body/order=30] 0
- `sp231!r3c1` [table/body/order=31] D
- `sp231!r3c2` [table/body/order=32] C
- `sp231!r3c3` [table/body/order=33] 0
- `sp346!r2c1` [table/body/order=34] E
- `sp346!r2c2` [table/body/order=35] C
- `sp346!r2c3` [table/body/order=36] 0
- `sp231!r2c1` [table/body/order=37] C
- `sp231!r2c2` [table/body/order=38] C
- `sp231!r2c3` [table/body/order=39] 0
- `sp116!r3c1` [table/body/order=40] B
- `sp116!r3c2` [table/body/order=41] C
- `sp116!r3c3` [table/body/order=42] 0
- `sp231!r4c1` [table/body/order=43] B
- `sp231!r4c2` [table/body/order=44] R
- `sp231!r4c3` [table/body/order=45] 1
- `sp346!r3c1` [table/body/order=46] F
- `sp346!r3c2` [table/body/order=47] C
- `sp346!r3c3` [table/body/order=48] 0
- `sp116!r4c1` [table/body/order=49] C
- `sp116!r4c2` [table/body/order=50] R
- `sp116!r4c3` [table/body/order=51] 1
- `sp231!r5c1` [table/body/order=52] A
- `sp231!r5c2` [table/body/order=53] R
- `sp231!r5c3` [table/body/order=54] 2
- `sp346!r4c1` [table/body/order=55] D
- `sp346!r4c2` [table/body/order=56] D
- `sp346!r4c3` [table/body/order=57] 3,072
- `sp116!r5c1` [table/body/order=58] D, E, F
- `sp116!r5c2` [table/body/order=59] unknown
- `sp116!r5c3` [table/body/order=60] -
- `sp231!r7c1` [table/body/order=61] F
- `sp231!r7c2` [table/body/order=62] D
- `sp231!r7c3` [table/body/order=63] 3,328
- `sp346!r5c1` [table/body/order=64] A, B, C
- `sp346!r5c2` [table/body/order=65] unknown
- `sp346!r5c3` [table/body/order=66] -
- `sp231!r6c1` [table/body/order=67] E
- `sp231!r6c2` [table/body/order=68] D
- `sp231!r6c3` [table/body/order=69] 3,072
- `sp34` [text/body/order=70] Without redistribution, only R3 (which runs both protocols) knows every network. The others reach only their own domain.
- `note!sp3` [note/note/order=-1] Scenario: the company runs RIP in the old part of the network (R1, R2) and EIGRP in the new part (R4, R5); R3 takes part in both processes. Without redistribution, each router knows only the networks of its own domain, plus the connected ones: R1 cannot reach D, E and F; R5 cannot reach A, B and C. Only R3 knows everything, having routes from both sources. Redistribution is the mechanism that injects routes learned by one process into the advertisements of the other. \n  \n Sources in the tables: C = connected, R = RIP, D = EIGRP (the notation of Cisco's 'show ip route'). EIGRP metrics are illustrative values.

### Slide 116
- `sp2` [text/title/order=0] Route redistribution (2 of 3): EIGRP → RIP
- `sp5` [text/body/order=1] RIP domain
- `sp7` [text/body/order=2] EIGRP domain
- `sp29` [text/body/order=3] redistribute eigrp → rip (seed 1)
- `sp23` [text/body/order=4] A
- `sp8` [text/body/order=5] R1
- `sp15` [text/body/order=6] B
- `sp9` [text/body/order=7] R2
- `sp17` [text/body/order=8] C
- `sp13` [text/body/order=9] R3
- `sp10` [text/body/order=10] R3
- `sp19` [text/body/order=11] D
- `sp11` [text/body/order=12] R4
- `sp21` [text/body/order=13] E
- `sp12` [text/body/order=14] R5
- `sp26` [text/body/order=15] F
- `sp27` [text/body/order=16] R3: boundary (both)
- `sp30` [text/body/order=17] Table of R1 (RIP)
- `sp32` [text/body/order=18] Table of R3
- `sp34` [text/body/order=19] Table of R5 (EIGRP)
- `sp117!r1c1` [table/body/order=20] Net
- `sp117!r1c2` [table/body/order=21] Source
- `sp117!r1c3` [table/body/order=22] Metric
- `sp233!r1c1` [table/body/order=23] Net
- `sp233!r1c2` [table/body/order=24] Source
- `sp233!r1c3` [table/body/order=25] Metric
- `sp349!r1c1` [table/body/order=26] Net
- `sp349!r1c2` [table/body/order=27] Source
- `sp349!r1c3` [table/body/order=28] Metric
- `sp117!r2c1` [table/body/order=29] A
- `sp117!r2c2` [table/body/order=30] C
- `sp117!r2c3` [table/body/order=31] 0
- `sp233!r2c1` [table/body/order=32] C
- `sp233!r2c2` [table/body/order=33] C
- `sp233!r2c3` [table/body/order=34] 0
- `sp117!r3c1` [table/body/order=35] B
- `sp117!r3c2` [table/body/order=36] C
- `sp117!r3c3` [table/body/order=37] 0
- `sp233!r3c1` [table/body/order=38] D
- `sp233!r3c2` [table/body/order=39] C
- `sp233!r3c3` [table/body/order=40] 0
- `sp349!r2c1` [table/body/order=41] E
- `sp349!r2c2` [table/body/order=42] C
- `sp349!r2c3` [table/body/order=43] 0
- `sp117!r4c1` [table/body/order=44] C
- `sp117!r4c2` [table/body/order=45] R
- `sp117!r4c3` [table/body/order=46] 1
- `sp233!r4c1` [table/body/order=47] B
- `sp233!r4c2` [table/body/order=48] R
- `sp233!r4c3` [table/body/order=49] 1
- `sp349!r3c1` [table/body/order=50] F
- `sp349!r3c2` [table/body/order=51] C
- `sp349!r3c3` [table/body/order=52] 0
- `sp117!r5c1` [table/body/order=53] D
- `sp117!r5c2` [table/body/order=54] R (redistr.)
- `sp117!r5c3` [table/body/order=55] 3
- `sp233!r5c1` [table/body/order=56] A
- `sp233!r5c2` [table/body/order=57] R
- `sp233!r5c3` [table/body/order=58] 2
- `sp349!r4c1` [table/body/order=59] D
- `sp349!r4c2` [table/body/order=60] D
- `sp349!r4c3` [table/body/order=61] 3,072
- `sp117!r6c1` [table/body/order=62] E
- `sp117!r6c2` [table/body/order=63] R (redistr.)
- `sp117!r6c3` [table/body/order=64] 3
- `sp233!r6c1` [table/body/order=65] E
- `sp233!r6c2` [table/body/order=66] D
- `sp233!r6c3` [table/body/order=67] 3,072
- `sp117!r7c1` [table/body/order=68] F
- `sp117!r7c2` [table/body/order=69] R (redistr.)
- `sp117!r7c3` [table/body/order=70] 3
- `sp233!r7c1` [table/body/order=71] F
- `sp233!r7c2` [table/body/order=72] D
- `sp233!r7c3` [table/body/order=73] 3,328
- `sp349!r5c1` [table/body/order=74] A, B, C
- `sp349!r5c2` [table/body/order=75] still unknown
- `sp349!r5c3` [table/body/order=76] -
- `sp36` [text/body/order=77] router rip \n  redistribute eigrp 100 metric 1
- `sp37` [text/body/order=78] Seed metric is mandatory: the EIGRP routes enter RIP with 1 hop (R2 sees 2, R1 sees 3). Traffic from A to F leaves R1 toward R3.
- `note!sp3` [note/note/order=-1] R3 is configured to redistribute the routes learned by EIGRP into the RIP process. Since the metrics are incompatible (3,072 does not fit in 'hops'), a seed metric must be set for the redistributed routes, for example 1 hop; R2 will see them with 2 and R1 with 3. Without the seed metric, many implementations drop the routes (RIP) or mark them unreachable. Now R1 and R2 reach D, E and F through the route via R3.

### Slide 117
- `sp2` [text/title/order=0] Route redistribution (3 of 3): both directions and the risks
- `sp5` [text/body/order=1] RIP domain
- `sp7` [text/body/order=2] EIGRP domain
- `sp31` [text/body/order=3] rip → eigrp
- `sp23` [text/body/order=4] A
- `sp8` [text/body/order=5] R1
- `sp15` [text/body/order=6] B
- `sp9` [text/body/order=7] R2
- `sp17` [text/body/order=8] C
- `sp13` [text/body/order=9] R3
- `sp10` [text/body/order=10] R3
- `sp19` [text/body/order=11] D
- `sp11` [text/body/order=12] R4
- `sp21` [text/body/order=13] E
- `sp12` [text/body/order=14] R5
- `sp26` [text/body/order=15] F
- `sp29` [text/body/order=16] eigrp → rip
- `sp27` [text/body/order=17] R3: boundary (both)
- `sp32` [text/body/order=18] Table of R1 (RIP)
- `sp34` [text/body/order=19] Table of R5 (EIGRP)
- `sp118!r1c1` [table/body/order=20] Net
- `sp118!r2c1` [table/body/order=21] A
- `sp118!r1c2` [table/body/order=22] Source
- `sp118!r2c2` [table/body/order=23] C
- `sp118!r1c3` [table/body/order=24] Metric
- `sp118!r2c3` [table/body/order=25] 0
- `sp235!r1c1` [table/body/order=26] Net
- `sp235!r2c1` [table/body/order=27] E
- `sp235!r1c2` [table/body/order=28] Source
- `sp235!r2c2` [table/body/order=29] C
- `sp235!r1c3` [table/body/order=30] Metric
- `sp235!r2c3` [table/body/order=31] 0
- `sp37` [text/body/order=32] Risks and defenses
- `sp118!r3c1` [table/body/order=33] B
- `sp118!r4c1` [table/body/order=34] C
- `sp118!r5c1` [table/body/order=35] D
- `sp118!r6c1` [table/body/order=36] E
- `sp118!r7c1` [table/body/order=37] F
- `sp39` [text/body/order=38] router eigrp 100 \n  redistribute rip metric 10000 100 255 1 1500 route-map RIP-to-EIGRP
- `sp118!r3c2` [table/body/order=39] C
- `sp118!r4c2` [table/body/order=40] R
- `sp118!r5c2` [table/body/order=41] R
- `sp118!r6c2` [table/body/order=42] R
- `sp118!r7c2` [table/body/order=43] R
- `sp118!r3c3` [table/body/order=44] 0
- `sp118!r4c3` [table/body/order=45] 1
- `sp118!r5c3` [table/body/order=46] 3
- `sp118!r6c3` [table/body/order=47] 3
- `sp118!r7c3` [table/body/order=48] 3
- `sp235!r3c1` [table/body/order=49] F
- `sp235!r4c1` [table/body/order=50] D
- `sp235!r5c1` [table/body/order=51] C
- `sp235!r6c1` [table/body/order=52] B
- `sp235!r7c1` [table/body/order=53] A
- `sp235!r3c2` [table/body/order=54] C
- `sp235!r4c2` [table/body/order=55] D
- `sp235!r5c2` [table/body/order=56] D EX (AD 170)
- `sp235!r6c2` [table/body/order=57] D EX
- `sp235!r7c2` [table/body/order=58] D EX
- `sp235!r3c3` [table/body/order=59] 0
- `sp235!r4c3` [table/body/order=60] 3,072
- `sp235!r5c3` [table/body/order=61] 2,816,000
- `sp235!r6c3` [table/body/order=62] 2,816,000
- `sp235!r7c3` [table/body/order=63] 2,816,000
- `sp38` [text/body/order=64] Feedback: a route returns to its domain of origin with a better metric → loop or suboptimal path \n Defenses: route tags + route-maps; prefix filters; AD (external 170 > RIP 120); one-way redistribution + default route
- `note!sp3` [note/note/order=-1] Mutual redistribution is completed: R3 also injects the RIP routes into EIGRP, with a seed metric expressed in EIGRP's five components (bandwidth, delay, reliability, load, MTU), and R4/R5 start reaching A, B and C. Mutual redistribution is powerful and dangerous: a route can return to its domain of origin with a better metric (route feedback) and create loops or suboptimal paths. Standard defenses: use route tags to avoid redistributing back what came from the other side, filter with prefix lists, and adjust administrative distance (external EIGRP has AD 170 precisely to lose against RIP, 120, in case of feedback). Whenever possible, prefer a single IGP or one-way redistribution with a default route in the other direction.

### Slide 151
- `sp2` [text/title/order=0] IPv6 addressing: 128 bits, three types, no broadcast
- `sp4` [text/body/order=1] Notation (RFC 4291, canonical form RFC 5952)
- `sp5` [text/body/order=2] 2001:0db8:0000:0000:0000:0000:0000:0001  →  2001:db8:0:0:0:0:0:1  →  2001:db8::1
- `sp6` [text/body/order=3] Eight 16-bit groups in hexadecimal; leading zeros omitted; a single run of zeros becomes '::'; lowercase; CIDR prefix (/64)
- `sp8` [text/body/order=4] Unicast
- `sp11` [text/body/order=5] Anycast
- `sp14` [text/body/order=6] Multicast
- `sp9` [text/body/order=7] Identifies one interface \n Global, unique local (ULA), link-local
- `sp12` [text/body/order=8] Same address on several interfaces; delivered to the 'nearest' one (IGP/BGP metric) \n Syntactically identical to unicast; DNS root, CDNs
- `sp15` [text/body/order=9] ff00::/8; delivered to all members of the group \n Replaces broadcast: ff02::1 = all nodes on the link
- `sp16` [text/body/order=10] Typical structure of a global unicast address (GUA)
- `sp17` [text/body/order=11] Global routing prefix (48 bits): 2001:db8:abcd
- `sp18` [text/body/order=12] Subnet ID (16): 0010
- `sp19` [text/body/order=13] Interface ID (64 bits): 0000:0000:0000:0001 (or EUI-64 / random)
- `sp20` [text/body/order=14] Subnets are /64 by convention (SLAAC requires it); organizations receive a /48 (65,536 subnets) or a /56; ISPs, a /32 or larger. 2^128 ≈ 3.4 × 10^38 addresses.
- `note!sp3` [note/note/order=-1] 128-bit addresses written as eight groups of four hexadecimal digits separated by colons; leading zeros in each group may be omitted and a single run of all-zero groups may be replaced by '::' (RFC 4291; canonical form in lowercase with the longest run of zeros compressed, RFC 5952). The prefix uses CIDR notation (/64). Three types: unicast (one interface), anycast (the nearest member of a set; syntactically identical to unicast) and multicast (all members of the group); there is no broadcast. The total of 2^128 addresses is the number the original displayed in its title: 340,282,366,920,938,463,463,374,607,431,768,211,456.

### Slide 152
- `sp2` [text/title/order=0] IPv6 address types and scopes
- `sp153!r1c1` [table/body/order=1] Type
- `sp153!r1c2` [table/body/order=2] Prefix
- `sp153!r1c3` [table/body/order=3] Scope and use
- `sp153!r1c4` [table/body/order=4] Reference
- `sp153!r2c1` [table/body/order=5] Global unicast (GUA)
- `sp153!r2c2` [table/body/order=6] 2000::/3
- `sp153!r2c3` [table/body/order=7] Routable on the Internet; allocated by IANA → RIR → ISP → organization (/48, /56)
- `sp153!r2c4` [table/body/order=8] RFC 4291
- `sp153!r3c1` [table/body/order=9] Unique local (ULA)
- `sp153!r3c2` [table/body/order=10] fc00::/7 (fd00::/8)
- `sp153!r3c3` [table/body/order=11] Private, not routable on the Internet; 40 random bits avoid collisions in mergers; no NAT
- `sp153!r3c4` [table/body/order=12] RFC 4193
- `sp153!r4c1` [table/body/order=13] Link-local
- `sp153!r4c2` [table/body/order=14] fe80::/10
- `sp153!r4c3` [table/body/order=15] Automatic on every interface; ND, next hop for OSPFv3/BGP; never routed
- `sp153!r4c4` [table/body/order=16] RFC 4291
- `sp153!r5c1` [table/body/order=17] Loopback / unspecified
- `sp153!r5c2` [table/body/order=18] ::1  /  ::
- `sp153!r5c3` [table/body/order=19] Equivalent to IPv4's 127.0.0.1 and 0.0.0.0
- `sp153!r5c4` [table/body/order=20] RFC 4291
- `sp153!r6c1` [table/body/order=21] IPv4-mapped
- `sp153!r6c2` [table/body/order=22] ::ffff:0:0/96
- `sp153!r6c3` [table/body/order=23] Represents IPv4 in dual-stack sockets (::ffff:203.0.113.5)
- `sp153!r6c4` [table/body/order=24] RFC 4291
- `sp153!r7c1` [table/body/order=25] NAT64 well-known
- `sp153!r7c2` [table/body/order=26] 64:ff9b::/96
- `sp153!r7c3` [table/body/order=27] IPv6 → IPv4 translation (DNS64 synthesizes AAAA)
- `sp153!r7c4` [table/body/order=28] RFC 6052
- `sp153!r8c1` [table/body/order=29] Documentation
- `sp153!r8c2` [table/body/order=30] 2001:db8::/32
- `sp153!r8c3` [table/body/order=31] Examples and courses (used in this deck)
- `sp153!r8c4` [table/body/order=32] RFC 3849
- `sp153!r9c1` [table/body/order=33] Multicast
- `sp153!r9c2` [table/body/order=34] ff00::/8
- `sp153!r9c3` [table/body/order=35] ff02:: link, ff05:: site, ff0e:: global; ff02::1 all nodes, ff02::2 routers, ff02::1:ffxx:xxxx solicited-node
- `sp153!r9c4` [table/body/order=36] RFC 4291
- `sp5` [text/body/order=37] 'Site-local' addresses (fec0::/10), planned in the drafts of the 1990s, were deprecated by RFC 3879 (2004) and replaced by ULAs.
- `note!sp3` [note/note/order=-1] Reference table. Global unicast (GUA, 2000::/3) is routable on the Internet; unique local (ULA, fc00::/7, in practice fd00::/8 with 40 random bits, RFC 4193) is the equivalent of private addresses, without NAT; link-local (fe80::/10) exists automatically on every interface and is used by ND and by the routing protocols as the next hop; ::1 is the loopback and :: the unspecified address. Special addresses: IPv4-mapped (::ffff:a.b.c.d) for dual-stack sockets; 64:ff9b::/96 for NAT64; 2001:db8::/32 for documentation. Multicast ff00::/8 carries the scope in the second nibble (1 interface, 2 link, 5 site, 8 organization, e global); well-known groups: ff02::1 all nodes, ff02::2 all routers, ff02::5/6 OSPF, ff02::9 RIPng, ff02::a EIGRP, ff02::d PIM, ff02::12 VRRP, ff02::1:2 DHCPv6 agents and ff02::1:ffxx:xxxx solicited-node.

### Slide 159
- `sp2` [text/title/order=0] Multicast: one sender, many receivers
- `sp5` [text/body/order=1] Unicast
- `sp8` [text/body/order=2] Broadcast
- `sp11` [text/body/order=3] Multicast
- `sp14` [text/body/order=4] Anycast
- `sp6` [text/body/order=5] 1 → 1 \n N copies for N receivers
- `sp9` [text/body/order=6] 1 → everyone on the link \n Interrupts those who do not want it; does not cross routers
- `sp12` [text/body/order=7] 1 → group (subscribers) \n One copy; the network replicates at the branches
- `sp15` [text/body/order=8] 1 → the nearest member of the group \n A single receiver; DNS root, CDN
- `sp21` [text/body/order=9] R2
- `sp38` [text/body/order=10] Applications in 2026
- `sp25` [text/body/order=11] A
- `sp28` [text/body/order=12] B
- `sp18` [text/body/order=13] 1 copy
- `sp16` [text/body/order=14] Source
- `sp19` [text/body/order=15] R1
- `sp22` [text/body/order=16] R3
- `sp31` [text/body/order=17] C
- `sp34` [text/body/order=18] D
- `sp36` [text/body/order=19] not subscribed: no traffic
- `sp39` [text/body/order=20] Carrier IPTV; stock market feeds \n Video and signaling on campuses; service discovery (mDNS, SSDP) \n Routing protocols (OSPF, EIGRP, VRRP) \n Public Internet: replaced by unicast CDNs
- `note!sp3` [note/note/order=-1] The notes of the original recalled that most high-level protocols (TCP, UDP, ISO TP) only offer unicast transmission: a node sends to one other node at a time. To deliver the same content to N receivers, unicast requires N copies at the source; broadcast delivers to everyone, including those who do not want it, and only within the link. Multicast (RFC 1112, 1989) delivers a single copy that the network replicates only at the branching points, and only to those who subscribed to the group (a class D address). Anycast, by contrast, delivers to a single receiver, the nearest one. Applications in 2026: carrier IPTV, distribution of financial market data, videoconferencing and signaling in corporate networks, service discovery (mDNS, SSDP) and, internally, the routing protocols themselves. On the public Internet multicast never became widespread; unicast CDNs took the place of the MBone.

### Slide 160
- `sp2` [text/title/order=0] IPv4 (and IPv6) multicast addresses
- `sp4` [text/body/order=1] 1110
- `sp5` [text/body/order=2] Multicast group identifier (28 bits)
- `sp9` [text/body/order=3] IPv6: ff00::/8
- `sp6` [text/body/order=4] Class D: 224.0.0.0 to 239.255.255.255 (224.0.0.0/4)
- `sp161!r1c1` [table/body/order=5] IPv4 range
- `sp161!r2c1` [table/body/order=6] 224.0.0.0/24
- `sp161!r3c1` [table/body/order=7] 224.0.1.0/24
- `sp161!r4c1` [table/body/order=8] 232.0.0.0/8
- `sp161!r5c1` [table/body/order=9] 233.0.0.0/8
- `sp161!r6c1` [table/body/order=10] 239.0.0.0/8
- `sp161!r1c2` [table/body/order=11] Use
- `sp161!r2c2` [table/body/order=12] Link-local control (TTL 1): .1 hosts, .2 routers, .5/.6 OSPF, .9 RIPv2, .10 EIGRP, .13 PIM, .18 VRRP, .22 IGMPv3, .251 mDNS
- `sp161!r3c2` [table/body/order=13] Internetwork control: 224.0.1.1 NTP, .39/.40 Auto-RP
- `sp161!r4c2` [table/body/order=14] Source-Specific Multicast (SSM)
- `sp161!r5c2` [table/body/order=15] GLOP: 233.X.Y.0/24 per 16-bit ASN
- `sp161!r6c2` [table/body/order=16] Administratively scoped (private): organization, site
- `sp161!r1c3` [table/body/order=17] Ref.
- `sp161!r2c3` [table/body/order=18] RFC 5771
- `sp161!r3c3` [table/body/order=19] RFC 5771
- `sp161!r4c3` [table/body/order=20] RFC 4607
- `sp161!r5c3` [table/body/order=21] RFC 3180
- `sp161!r6c3` [table/body/order=22] RFC 2365
- `sp10` [text/body/order=23] ff | flags | scope | group ID (112 bits) \n Scopes: 1 interface, 2 link, 4 admin, 5 site, 8 organization, e global \n ff02::1 all nodes, ff02::2 all routers, ff02::5/6 OSPFv3, ff02::9 RIPng, ff02::a EIGRP, ff02::d PIM, ff02::12 VRRP, ff02::1:2 DHCPv6 \n ff02::1:ffxx:xxxx solicited-node (ND) \n ff3x::/32 SSM; ff05::/16 site; ff0e::/16 global \n Registry: IANA IPv6 Multicast Address Space Registry
- `note!sp3` [note/note/order=-1] A class D address (1110 + 28 bits of group identifier) designates a multicast group: 224.0.0.0 to 239.255.255.255. IANA reserves ranges: 224.0.0.0/24 (link-local control, TTL 1, never forwarded: 224.0.0.1 all hosts, .2 all routers, .5 and .6 OSPF, .9 RIPv2, .10 EIGRP, .13 PIM, .18 VRRP, .22 IGMPv3, .251 mDNS); 224.0.1.0/24 (internetwork control: 224.0.1.1 NTP, .39 and .40 Auto-RP); 232.0.0.0/8 (SSM, RFC 4607); 233.0.0.0/8 (GLOP, derived from the ASN, RFC 3180); 239.0.0.0/8 (administratively scoped, RFC 2365, the '10.0.0.0/8 of multicast'). In IPv6, ff00::/8 with flags and scope in the second byte: ff02::1 all nodes, ff02::2 routers, ff02::5/6 OSPF, ff02::9 RIPng, ff02::a EIGRP, ff02::d PIM, ff02::12 VRRP, ff05::/16 site scope, ff3x::/32 SSM. Official registry: RFC 5771 and the IANA Multicast Address Space Registry.

### Slide 161
- `sp2` [text/title/order=0] Mapping IP multicast addresses to MAC addresses
- `sp4` [text/body/order=1] IPv4 (RFC 1112): 239.1.1.1 → 01-00-5E-01-01-01
- `sp5` [text/body/order=2] IP address \n (class D)
- `sp6` [text/body/order=3] 1110
- `sp7` [text/body/order=4] 11110 (5 bits dropped)
- `sp8` [text/body/order=5] 00000001 00000001 00000001 (23 bits copied)
- `sp10` [text/body/order=6] MAC address \n (48 bits)
- `sp11` [text/body/order=7] 00000001 00000000 01011110 (01-00-5E)
- `sp12` [text/body/order=8] 0
- `sp13` [text/body/order=9] 00000001 00000001 00000001
- `sp14` [text/body/order=10] 01-00-5E-01-01-01: IANA OUI (01-00-5E) + bit 0 + 23 bits of the group
- `sp16` [text/body/order=11] 32-to-1 ambiguity
- `sp19` [text/body/order=12] IPv6 (RFC 2464)
- `sp17` [text/body/order=13] 5 bits of the group do not fit in the MAC: 2^5 = 32 groups share the same MAC \n 224.1.1.1, 224.129.1.1, 225.1.1.1 ... 239.129.1.1 → all 01-00-5E-01-01-01 \n The NIC accepts; IP discards the groups not joined (CPU cost)
- `sp20` [text/body/order=14] 33-33 + the 32 least significant bits of the group \n ff02::1 → 33-33-00-00-00-01; ff02::1:ff12:3456 (solicited-node) → 33-33-ff-12-34-56 \n Switches with MLD snooping filter per group
- `note!sp3` [note/note/order=-1] So that an Ethernet NIC can filter the groups of interest in hardware, the IP multicast address is mapped to a multicast MAC deterministically (RFC 1112): the 23 least significant bits of the group address are copied into the 23 least significant bits of the MAC 01-00-5E-00-00-00 (the IANA block; bit 24 is always 0). Since the group has 28 bits and only 23 are used, 5 bits are lost: 32 different groups share the same MAC (224.1.1.1, 224.129.1.1, 225.1.1.1, ..., 239.129.1.1 → 01-00-5E-01-01-01), and it is up to IP to filter what the NIC let through. In IPv6 the mapping uses 33-33 followed by the 32 least significant bits of the group (RFC 2464). Switches with IGMP/MLD snooping use these MACs (or rather, the IP groups) to forward multicast only to the ports with members.
