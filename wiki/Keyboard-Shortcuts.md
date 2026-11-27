# Keyboard Shortcuts

ExpenseTracker includes desktop productivity shortcuts routed by `<expense-app>` (`public/js/components/expense-app.js`):

| macOS | Windows / Linux | Action | Description |
| :--- | :--- | :--- | :--- |
| `Shift + Enter` | `Shift + Enter` | **Toggle Add Dialog** | Open or close the unified Add Expense modal |
| `Cmd + Enter` | `Ctrl + Enter` | **Submit / Search** | Submit expense / AI extraction in Add dialog, or execute search |
| `Alt + S` | `Alt + S` | **Toggle Daily Chart** | Expand or collapse the `<expense-stats>` daily stacked bar chart |
| `Alt + E` | `Alt + E` | **Export CSV** | Download UTF-8 BOM `.csv` file |
| `Alt + D` | `Alt + D` | **Export DB** | Download standalone checkpointed SQLite `.db` snapshot |
| `Alt + H` | `Alt + H` | **Toggle Total Bar** | Show or hide the bottom total amount summary bar |
| `Escape` | `Escape` | **Dismiss / Reset** | Close open modals or reset active search filters |
| `Cmd + Backspace` | `Ctrl + Backspace` | **Delete Latest** | Delete the most recent expense record (ignored while typing in inputs) |
