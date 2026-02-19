import discord
from discord.ext import commands
import sqlite3

TOKEN = "TOKEN"
PREFIX = "."

intents = discord.Intents.default()
intents.message_content = True

bot = commands.Bot(command_prefix=PREFIX, intents=intents)

# ==========================
# DATABASE SETUP
# ==========================
db = sqlite3.connect("resell.db")
cursor = db.cursor()

cursor.execute("""
CREATE TABLE IF NOT EXISTS custom_prices (
    item TEXT PRIMARY KEY,
    price REAL
)
""")

cursor.execute("""
CREATE TABLE IF NOT EXISTS categories (
    name TEXT PRIMARY KEY,
    price REAL
)
""")

# ==========================
# DEFAULT CATEGORY PRICES
# ==========================
default_categories = {
    "clothing": 55,
    "cologne": 35,
    "airpods": 35,
    "jordans": 65,
    "watches": 180
}

for cat, price in default_categories.items():
    cursor.execute("INSERT OR IGNORE INTO categories (name, price) VALUES (?, ?)", (cat, price))

db.commit()

# ==========================
# CATEGORY DETECTION
# ==========================
def detect_category(item: str):
    name = item.lower()
    if "jordan" in name or "retro" in name:
        return "jordans"
    if "airpods" in name:
        return "airpods"
    if "cartier" in name or "ap" in name or "audemars" in name:
        return "watches"
    if "cologne" in name or "dior" in name or "ysl" in name or "chanel" in name:
        return "cologne"
    
    clothing_keywords = [
        "shirt","tee","hoodie","jacket","pants","jeans","shorts",
        "sweater","coat","tracksuit","nike tech","sweats",
        "supreme","bape","sp5der","vlone","essentials"
    ]
    if any(word in name for word in clothing_keywords):
        return "clothing"
    
    return None

# ==========================
# EVENTS
# ==========================
@bot.event
async def on_ready():
    print(f"Logged in as {bot.user}")

# ==========================
# COMMANDS
# ==========================

# Show categories
@bot.command()
async def categories(ctx):
    cursor.execute("SELECT * FROM categories")
    rows = cursor.fetchall()
    description = "\n".join([f"• **{r[0]}** — ${r[1]}" for r in rows])
    
    embed = discord.Embed(title="📦 Categories & Prices", description=description, color=discord.Color.blue())
    await ctx.send(embed=embed)

# Set category price (Admin)
@bot.command()
@commands.has_permissions(administrator=True)
async def setcategoryprice(ctx, category: str, price: float):
    cursor.execute("INSERT OR REPLACE INTO categories (name, price) VALUES (?, ?)", (category.lower(), price))
    db.commit()
    await ctx.send(f"✅ Updated {category} to ${price}")

# Add custom item price (Admin)
@bot.command()
@commands.has_permissions(administrator=True)
async def addprice(ctx, *args):
    if len(args) < 2:
        return await ctx.send("Usage: .addprice <item> <price>")
    
    price = args[-1]
    item = " ".join(args[:-1])
    
    try:
        price = float(price)
    except ValueError:
        return await ctx.send("Price must be a number.")
    
    cursor.execute("INSERT OR REPLACE INTO custom_prices (item, price) VALUES (?, ?)", (item.lower(), price))
    db.commit()
    await ctx.send(f"✅ Custom price set for {item} → ${price}")

# Price command
@bot.command()
async def price(ctx, *args):
    item = " ".join(args)
    if not item:
        return await ctx.send("Usage: .price <item>")
    
    cursor.execute("SELECT * FROM custom_prices WHERE item = ?", (item.lower(),))
    row = cursor.fetchone()
    
    if row:
        embed = discord.Embed(title=f"💰 {item}", description=f"Custom Price: **${row[1]}**", color=discord.Color.green())
        return await ctx.send(embed=embed)
    
    category = detect_category(item)
    if not category:
        return await ctx.send("Item not found.")
    
    cursor.execute("SELECT * FROM categories WHERE name = ?", (category,))
    cat_row = cursor.fetchone()
    if not cat_row:
        return await ctx.send("Category not configured.")
    
    embed = discord.Embed(title=f"💰 {item}", description=f"Category ({category}) Price: **${cat_row[1]}**", color=discord.Color.blue())
    await ctx.send(embed=embed)

# Profit calculator
@bot.command()
async def profit(ctx, *args):
    if len(args) < 2:
        return await ctx.send("Usage: .profit <item> <buy price>")
    
    try:
        buy = float(args[-1])
    except ValueError:
        return await ctx.send("Buy price must be a number.")
    
    item = " ".join(args[:-1])
    category = detect_category(item)
    if not category:
        return await ctx.send("Item not found.")
    
    cursor.execute("SELECT * FROM categories WHERE name = ?", (category,))
    row = cursor.fetchone()
    if not row:
        return await ctx.send("Category not found.")
    
    sell = row[1]
    profit_value = sell - buy
    percent = round((profit_value / buy) * 100, 2)
    
    embed = discord.Embed(title=f"📊 {item} Profit", color=discord.Color.green() if profit_value >=0 else discord.Color.red())
    embed.add_field(name="Buy Price", value=f"${buy}", inline=True)
    embed.add_field(name="Sell Price", value=f"${sell}", inline=True)
    embed.add_field(name="Profit", value=f"${profit_value} ({percent}%)", inline=True)
    await ctx.send(embed=embed)

# Bulk profit
@bot.command()
async def bulk(ctx, *args):
    if len(args) < 3:
        return await ctx.send("Usage: .bulk <item> <buy price> <quantity>")
    
    try:
        buy = float(args[-2])
        quantity = int(args[-1])
    except ValueError:
        return await ctx.send("Buy price must be a number and quantity must be an integer.")
    
    item = " ".join(args[:-2])
    category = detect_category(item)
    if not category:
        return await ctx.send("Item not found.")
    
    cursor.execute("SELECT * FROM categories WHERE name = ?", (category,))
    row = cursor.fetchone()
    if not row:
        return await ctx.send("Category not found.")
    
    sell = row[1]
    total_buy = buy * quantity
    total_sell = sell * quantity
    total_profit = total_sell - total_buy
    
    embed = discord.Embed(title=f"📦 Bulk Profit - {item}", color=discord.Color.purple())
    embed.add_field(name="Quantity", value=f"{quantity}", inline=True)
    embed.add_field(name="Total Cost", value=f"${total_buy}", inline=True)
    embed.add_field(name="Total Revenue", value=f"${total_sell}", inline=True)
    embed.add_field(name="Total Profit", value=f"${total_profit}", inline=True)
    await ctx.send(embed=embed)

bot.run(TOKEN)
