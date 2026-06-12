import requests
import urllib3
import time

urllib3.disable_warnings(urllib3.exceptions.InsecureRequestWarning)

# ==========================================
# CONFIGURATION
# ==========================================

TOKEN = "4fcf3f78138f61fe6273dbd1d6c05f15e30496d7a085919bbcdcf11f271dcecf3ca2297cef0d2ee03343a9959be17817fbd6afc7533d14a8e7f6a3ed4fc134a082776e2f22295a379619c7c3353f8abcedcbdd7c28fbd5d55d9d1258bb74b449bfe109a2dadffc0bfdc8a1d84da89a8de035b57dfac610d4e68bda02a8a0d74d2694c2f864b1cabbfc0f015412f75ec21e1aa344ffa3918f7d43d5ba1e85b04a38b96fde8083a379f068754cb1c4811bf75f3a41f3344c41a26cc2f5f060f14b498e2cece8a3a31aa3824b61c3569c7446acd22cc57c8c0697cb2537f211c44fa6ae744b4759165a780374a46da59a8933a877d38a32664213b3913c0c1e06f37bd47c59b3169d649a6b07ef377301e803501a3c5eec9f01bd54a222c120bd12cc8b5e5bd3536a60f4564d9a2af22c5cccfe7eb9b75429b4a138ada923b4802de1ad8aa633f473c169070fe7d0ae286b6255798e64a0a3be9e2e5eeeb06cfebd"

BASE_URL = "https://apikbocwwb.karnataka.gov.in/api/backoffice/ticket"

headers = {
    "Authorization": f"Bearer {TOKEN}",
    "Accept": "application/json",
    "Content-Type": "application/json"
}


# ==========================================
# API METHODS
# ==========================================

def get_assignees():
    url = f"{BASE_URL}/assignees"

    response = requests.get(
        url,
        headers=headers,
        verify=False
    )

    response.raise_for_status()

    return response.json()["data"]


def get_count(user_id, status):
    url = (
        f"{BASE_URL}/list"
        f"?limit=10"
        f"&start=0"
        f"&assigned_to={user_id}"
        f"&status={status}"
    )

    response = requests.get(
        url,
        headers=headers,
        verify=False
    )

    response.raise_for_status()

    return response.json()["message"]["total_count"]


def get_all_tickets(user_id, status):

    tickets = []

    start = 0
    limit = 100

    while True:

        url = (
            f"{BASE_URL}/list"
            f"?limit={limit}"
            f"&start={start}"
            f"&assigned_to={user_id}"
            f"&status={status}"
        )

        response = requests.get(
            url,
            headers=headers,
            verify=False
        )

        response.raise_for_status()

        data = response.json()["message"]

        rows = data["values"]

        if not rows:
            break

        tickets.extend(rows)

        if len(tickets) >= data["total_count"]:
            break

        start += limit

    return tickets


def assign_ticket(ticket_id, target_user):

    url = f"{BASE_URL}/assign/{ticket_id}"

    payload = {
        "assigned_to": target_user
    }

    response = requests.put(
        url,
        headers=headers,
        json=payload,
        verify=False
    )

    return response.status_code == 200


# ==========================================
# LOAD USERS
# ==========================================

users = get_assignees()

print("\n======================================")
print("AVAILABLE USERS")
print("======================================")

for user in users:
    print(f"{user['id']:<5} {user['full_name']}")

print("======================================")

# ==========================================
# SOURCE USER
# ==========================================

source_user = int(
    input("\nEnter SOURCE User ID: ").strip()
)

source_name = next(
    (
        user["full_name"]
        for user in users
        if user["id"] == source_user
    ),
    "Unknown"
)

print(
    f"\nSelected Source User: "
    f"{source_name} ({source_user})"
)

# ==========================================
# STATUSS
# ==========================================

status_map = {
    1: "Open",
    2: "Replied",
    3: "Waiting For Reply",
    4: "Closed",
    5: "Resolved"
}

print("\n======================================")
print("TICKET STATUS SUMMARY")
print("======================================")

status_counts = {}
grand_total = 0

for status_id, status_name in status_map.items():

    try:

        count = get_count(
            source_user,
            status_name
        )

        status_counts[status_id] = {
            "name": status_name,
            "count": count
        }

        grand_total += count

        print(
            f"{status_id:<3} -> "
            f"{status_name:<20} ({count})"
        )

    except Exception:

        print(
            f"{status_id:<3} -> "
            f"{status_name:<20} (ERROR)"
        )

print(
    f"6   -> {'ALL':<20} ({grand_total})"
)

print("======================================")

# ==========================================
# STATUS SELECTION
# ==========================================

status_choice = int(
    input(
        "\nEnter Status ID: "
    ).strip()
)

if status_choice == 6:

    selected_status = "ALL"

elif status_choice in status_counts:

    selected_status = status_counts[status_choice]["name"]

else:

    print("Invalid Status ID")
    exit()

# ==========================================
# FETCH TICKETS
# ==========================================

if selected_status == "ALL":

    tickets = []

    for status_id, status_data in status_counts.items():

        status_name = status_data["name"]

        tickets.extend(
            get_all_tickets(
                source_user,
                status_name
            )
        )

else:

    tickets = get_all_tickets(
        source_user,
        selected_status
    )

# Safety filter
tickets = [
    ticket
    for ticket in tickets
    if str(ticket[11]) == str(source_user)
]

available_count = len(tickets)

print(
    f"\nAvailable Tickets : "
    f"{available_count}"
)

if available_count == 0:

    print("No tickets found")
    exit()

# ==========================================
# HOW MANY TICKETS
# ==========================================

transfer_count = int(
    input(
        f"\nHow many tickets do you want to transfer? "
        f"(1-{available_count}): "
    )
)

if transfer_count <= 0:

    print("Invalid Count")
    exit()

if transfer_count > available_count:

    transfer_count = available_count

tickets = tickets[:transfer_count]

print(
    f"\nSelected {len(tickets)} tickets."
)

# ==========================================
# TARGET USER
# ==========================================

target_user = int(
    input(
        "\nEnter TARGET User ID: "
    ).strip()
)

target_name = next(
    (
        user["full_name"]
        for user in users
        if user["id"] == target_user
    ),
    "Unknown"
)

# ==========================================
# SUMMARY
# ==========================================

print("\n======================================")
print("REASSIGNMENT SUMMARY")
print("======================================")

print(
    f"Source User : "
    f"{source_name} ({source_user})"
)

print(
    f"Target User : "
    f"{target_name} ({target_user})"
)

print(
    f"Status      : "
    f"{selected_status}"
)

print(
    f"Ticket Count: "
    f"{len(tickets)}"
)

print("======================================")

print("\nSample Tickets")

for ticket in tickets[:10]:

    print(
        f"{ticket[0]} | "
        f"{ticket[4]} | "
        f"{ticket[2][:80]}"
    )

# ==========================================
# CONFIRM
# ==========================================

confirm = input(
    "\nType YES to Continue: "
).strip().lower()

if confirm != "yes":

    print("Operation Cancelled")
    exit()

# ==========================================
# REASSIGN
# ==========================================

success = 0
failed = 0

print("\nStarting Reassignment...\n")

for ticket in tickets:

    ticket_id = ticket[0]

    try:

        if assign_ticket(
            ticket_id,
            target_user
        ):

            success += 1

            print(
                f"✓ Ticket {ticket_id}"
            )

        else:

            failed += 1

            print(
                f"✗ Ticket {ticket_id}"
            )

    except Exception as e:

        failed += 1

        print(
            f"✗ Ticket {ticket_id} : {e}"
        )

    time.sleep(0.1)

# ==========================================
# RESULT
# ==========================================

print("\n======================================")
print("REASSIGNMENT COMPLETED")
print("======================================")
print(f"Success : {success}")
print(f"Failed  : {failed}")
print("======================================")