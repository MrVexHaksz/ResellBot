const { Client, GatewayIntentBits, EmbedBuilder, PermissionsBitField } = require('discord.js');
const sqlite3 = require('sqlite3').verbose();

const PREFIX = ".";
const TOKEN = "MTQ3Mzg3Mjc5NTU4MTgxMjg2OA.GXaY7M.gE6GtPDKLvHcx2BY6EjAv5kGEebjIeqZO2yYxQ";

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent
    ]
});

const db = new sqlite3.Database('./resell.db');

// ==========================
// DATABASE SETUP
// ==========================

db.serialize(() => {
    db.run(`
        CREATE TABLE IF NOT EXISTS custom_prices (
            item TEXT PRIMARY KEY,
            price REAL
        )
    `);

    db.run(`
        CREATE TABLE IF NOT EXISTS categories (
            name TEXT PRIMARY KEY,
            price REAL
        )
    `);
});

// ==========================
// DEFAULT CATEGORY PRICES
// ==========================

const defaultCategories = {
    clothing: 55,
    cologne: 35,
    airpods: 35,
    jordans: 65,
    watches: 180
};

// Insert defaults if not exist
for (const cat in defaultCategories) {
    db.run(
        `INSERT OR IGNORE INTO categories (name, price) VALUES (?, ?)`,
        [cat, defaultCategories[cat]]
    );
}

// ==========================
// CATEGORY DETECTION
// ==========================

function detectCategory(item) {
    const name = item.toLowerCase();

    if (name.includes("jordan") || name.includes("retro"))
        return "jordans";

    if (name.includes("airpods"))
        return "airpods";

    if (name.includes("cartier") || name.includes("ap") || name.includes("audemars"))
        return "watches";

    if (name.includes("cologne") || name.includes("dior") || name.includes("ysl") || name.includes("chanel"))
        return "cologne";

    const clothingKeywords = [
        "shirt","tee","hoodie","jacket","pants","jeans","shorts",
        "sweater","coat","tracksuit","nike tech","sweats",
        "supreme","bape","sp5der","vlone","essentials"
    ];

    if (clothingKeywords.some(word => name.includes(word)))
        return "clothing";

    return null;
}

client.once("clientReady", () => {
    console.log(`Logged in as ${client.user.tag}`);
});

client.on("messageCreate", (message) => {
    if (!message.content.startsWith(PREFIX) || message.author.bot) return;

    const args = message.content.slice(PREFIX.length).trim().split(/ +/);
    const cmd = args.shift().toLowerCase();

    // ==========================
    // SHOW CATEGORIES
    // ==========================
    if (cmd === "categories") {
        db.all(`SELECT * FROM categories`, [], (err, rows) => {
            const list = rows.map(r => `• **${r.name}** — $${r.price}`).join("\n");

            const embed = new EmbedBuilder()
                .setTitle("📦 Categories & Prices")
                .setColor("Blue")
                .setDescription(list);

            message.channel.send({ embeds: [embed] });
        });
    }

    // ==========================
    // SET CATEGORY PRICE (ADMIN)
    // ==========================
    if (cmd === "setcategoryprice") {
        if (!message.member.permissions.has(PermissionsBitField.Flags.Administrator))
            return message.reply("Admin only.");

        const category = args[0];
        const price = parseFloat(args[1]);

        if (!category || isNaN(price))
            return message.reply("Usage: .setcategoryprice <category> <price>");

        db.run(`INSERT OR REPLACE INTO categories (name, price) VALUES (?, ?)`,
            [category.toLowerCase(), price]);

        message.reply(`✅ Updated ${category} to $${price}`);
    }

    // ==========================
    // ADD CUSTOM ITEM PRICE (ADMIN)
    // ==========================
    if (cmd === "addprice") {
        if (!message.member.permissions.has(PermissionsBitField.Flags.Administrator))
            return message.reply("Admin only.");

        const item = args.slice(0, -1).join(" ");
        const price = parseFloat(args[args.length - 1]);

        if (!item || isNaN(price))
            return message.reply("Usage: .addprice <item> <price>");

        db.run(`INSERT OR REPLACE INTO custom_prices (item, price) VALUES (?, ?)`,
            [item.toLowerCase(), price]);

        message.reply(`✅ Custom price set for ${item} → $${price}`);
    }

    // ==========================
    // PRICE COMMAND
    // ==========================
    if (cmd === "price") {
        const item = args.join(" ");
        if (!item) return message.reply("Usage: .price <item>");

        db.get(`SELECT * FROM custom_prices WHERE item = ?`,
            [item.toLowerCase()], (err, row) => {

            if (row) {
                const embed = new EmbedBuilder()
                    .setTitle(`💰 ${item}`)
                    .setColor("Green")
                    .setDescription(`Custom Price: **$${row.price}**`);
                return message.channel.send({ embeds: [embed] });
            }

            const category = detectCategory(item);
            if (!category) return message.reply("Item not found.");

            db.get(`SELECT * FROM categories WHERE name = ?`,
                [category], (err, catRow) => {

                if (!catRow) return message.reply("Category not configured.");

                const embed = new EmbedBuilder()
                    .setTitle(`💰 ${item}`)
                    .setColor("Blue")
                    .setDescription(`Category (${category}) Price: **$${catRow.price}**`);

                message.channel.send({ embeds: [embed] });
            });
        });
    }

    // ==========================
    // PROFIT CALCULATOR
    // ==========================
    if (cmd === "profit") {
        const item = args.slice(0, -1).join(" ");
        const buy = parseFloat(args[args.length - 1]);

        if (!item || isNaN(buy))
            return message.reply("Usage: .profit <item> <buy price>");

        const category = detectCategory(item);
        if (!category) return message.reply("Item not found.");

        db.get(`SELECT * FROM categories WHERE name = ?`,
            [category], (err, row) => {

            if (!row) return message.reply("Category not found.");

            const sell = row.price;
            const profit = sell - buy;
            const percent = ((profit / buy) * 100).toFixed(2);

            const embed = new EmbedBuilder()
                .setTitle(`📊 ${item} Profit`)
                .setColor(profit >= 0 ? "Green" : "Red")
                .addFields(
                    { name: "Buy Price", value: `$${buy}`, inline: true },
                    { name: "Sell Price", value: `$${sell}`, inline: true },
                    { name: "Profit", value: `$${profit.toFixed(2)} (${percent}%)` }
                );

            message.channel.send({ embeds: [embed] });
        });
    }

    // ==========================
    // BULK PROFIT
    // ==========================
    if (cmd === "bulk") {
        const item = args.slice(0, -2).join(" ");
        const buy = parseFloat(args[args.length - 2]);
        const quantity = parseInt(args[args.length - 1]);

        if (!item || isNaN(buy) || isNaN(quantity))
            return message.reply("Usage: .bulk <item> <buy price> <quantity>");

        const category = detectCategory(item);
        if (!category) return message.reply("Item not found.");

        db.get(`SELECT * FROM categories WHERE name = ?`,
            [category], (err, row) => {

            const sell = row.price;
            const totalBuy = buy * quantity;
            const totalSell = sell * quantity;
            const totalProfit = totalSell - totalBuy;

            const embed = new EmbedBuilder()
                .setTitle(`📦 Bulk Profit - ${item}`)
                .setColor("Purple")
                .addFields(
                    { name: "Quantity", value: `${quantity}`, inline: true },
                    { name: "Total Cost", value: `$${totalBuy}`, inline: true },
                    { name: "Total Revenue", value: `$${totalSell}`, inline: true },
                    { name: "Total Profit", value: `$${totalProfit}` }
                );

            message.channel.send({ embeds: [embed] });
        });
    }
});

client.login(TOKEN);
