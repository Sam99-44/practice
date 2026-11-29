from random import randint, choice, sample, shuffle
from threading import Lock
from math import isqrt
from ... import mathjax, sections

TOPICS = {'Integers': [
    'Properties of Integers',
    'Addition and Subtraction',
    'Multiplication and Division',
    'Combined Operations',
    'Powers and Roots',
    'Missing Values and Equations',
    'Solving Problems with Integers',
    'Exam-Style Calculations',
]}

# Each mode is a different task or mathematical method, not just different numbers.
FAMILIES = {
 'Properties of Integers': {
   'foundation':['additive_inverse','zero_identity','multiplicative_identity','commutative_add','associative_add','distributive','subtract_negative'],
   'advanced':['missing_property','distributive_missing','inverse_nested','property_counterexample','factor_distribute','inverse_equation','zero_product']},
 'Addition and Subtraction': {
   'foundation':['add_opposites','subtract_negative','mixed_three','inverse_distance','negative_sum','difference_of_negatives'],
   'advanced':['nested_subtraction','missing_addend','missing_subtrahend','difference_compare','balanced_sum','bracketed_sum','sign_reversal']},
 'Multiplication and Division': {
   'foundation':['negative_product','two_negatives','negative_quotient','repeated_addition','sign_count','missing_factor'],
   'advanced':['product_quotient','missing_divisor','sign_chain','equal_products','multi_factor','reverse_product']},
 'Combined Operations': {
   'foundation':['multiply_then_add','bracket_then_multiply','divide_then_subtract','distribute_negatives','zero_bracket','negative_brackets','exam_distribute_negative','exam_signed_product','exam_nested_mix'],
   'advanced':['double_bracket','mixed_quotients','product_sum','multiple_operations','nested_bodmas','distribute_compare','exam_fraction_product','exam_fraction_bracket','exam_division_power']},
 'Powers and Roots': {
   'foundation':['negative_square','square_negative','cube_negative','square_root_difference','cube_root','sum_of_powers','exam_square_scope','exam_roots_nested'],
   'advanced':['opposite_squares','powers_roots_mix','negative_of_power','cube_root_expression','zero_exponent_context','nested_powers','exam_root_product','exam_roots_fraction','exam_powers_order']},
 'Missing Values and Equations': {
   'foundation':['addition_equation','subtraction_equation','multiplication_equation','divide_equation','inverse_equation'],
   'advanced':['two_step_equation','bracket_equation','both_sides','negative_coefficient','difference_equation','reverse_BODMAS']},
 'Exam-Style Calculations': {
   'foundation': ['exam_distribute_negative','exam_signed_product','exam_nested_mix','exam_square_scope','exam_roots_nested','exam_root_product'],
   'advanced': ['exam_fraction_product','exam_fraction_bracket','exam_division_power','exam_roots_fraction','exam_powers_order','exam_negative_brackets'],
 },
 'Solving Problems with Integers': {
   'foundation':['age_years_ago','age_years_ahead','shop_change','shop_return','shop_shortfall','stock_delivery','stock_sales','stock_returns','savings_goal','debt_payment','bank_balance','lift_floors','temperature_change','temperature_difference','sports_points','match_goal_difference','depth_change','height_difference','library_overdue','bus_passengers','market_profit','phone_credit'],
   'advanced':['age_three_people','age_difference_future','budget_multiple_items','shop_refund_debt','shop_target_sales','stock_reverse','stock_damaged','stock_warehouse_transfer','savings_reverse','debt_sequence','bank_fee_balance','lift_reverse','lift_multi_stage','temperature_reverse','temperature_change_combination','sports_signed_scoring','league_points','depth_comparison','sea_level_round_trip','distance_reverse','event_ticket_balance','small_business_profit','inventory_stocktake','multi_person_gifts']},
}
_lock=Lock()
_decks={}

def _mode(skill, level):
    key=(skill,level)
    with _lock:
        if not _decks.get(key):
            values=list(FAMILIES[skill][level]); shuffle(values); _decks[key]=values
        return _decks[key].pop()

def _signed(n):
    return f'({n})' if n < 0 else str(n)

def _math(q, result, rationale, working, rule='None.', instruction='Calculate:', hint='Apply the sign rules and the order of operations.'):
    # working is a list of alternated short explanations and MathJax formulae.
    return q, instruction, int(result), rule, rationale, working, hint


def _exam_build(mode):
    """Original non-calculator, exam-style calculations with verified integer answers.

    All formulae are assembled alongside their integer result. Every calculation
    has explicit prerequisite steps rather than jumping to the final answer.
    """
    a=randint(3,12)
    b=randint(2,9)
    c=randint(2,7)
    instruction='Without using a calculator, calculate:'
    hint='Identify the first operation using BODMAS. Pay attention to negative signs and brackets.'
    rule=r'\text{BODMAS and the integer sign rules}'

    def done(q, answer, reason, steps, formula=rule, extra_hint=hint):
        return _math(q, answer, reason, steps, formula, instruction, extra_hint)

    if mode=='exam_distribute_negative':
        # Original analogue of calculating a multiplier outside a signed bracket.
        factor=randint(4,18)
        left=-randint(12,45)
        right=randint(5,18)
        ans=factor*(left+right)
        q=rf'{factor}({left}+{right})'
        return done(q,ans,'Use the distributive property or simplify inside the brackets first.',[
            'Multiply the number outside the brackets by each term.',
            mathjax(rf'{factor}({left}+{right})=({factor*left})+{factor*right}'),
            'Add the signed products.',mathjax(rf'={ans}')],
            r'a(b+c)=ab+ac')

    if mode=='exam_signed_product':
        first=-a; second=-b
        ans=-(a*b)
        q=rf'-({first})\times({second})'
        return done(q,ans,'The negative sign outside the first bracket reverses its sign. A positive multiplied by a negative is negative.',[
            'Simplify the negative of a negative integer.', mathjax(rf'-({first})={a}'),
            'Multiply using the integer sign rule.', mathjax(rf'{a}\times({second})={ans}')],
            r'-(-a)=a\quad\text{and}\quad (+a)(-b)=-ab')

    if mode=='exam_nested_mix':
        factor=-randint(2,8)
        inner=-randint(3,16)
        added=randint(1,11)
        outer=randint(4,20)
        product=factor*(inner+added)
        ans=product+outer
        q=rf'{factor}({inner}+{added})+{outer}'
        return done(q,ans,'Calculate the bracket, multiply by the signed factor and then add.',[
            'Simplify inside the brackets.',mathjax(rf'{inner}+{added}={inner+added}'),
            'Multiply.',mathjax(rf'{factor}\times({inner+added})={product}'),
            'Add the remaining term.',mathjax(rf'{product}+{outer}={ans}')])

    if mode=='exam_square_scope':
        # Tests the important difference between -(-a)^2 and (-a)^2.
        ans=-(a*a)+b*b
        q=rf'-(-{a})^2+(-{b})^2'
        return done(q,ans,'Square the negative bases first, then apply the subtraction sign outside the first square.',[
            'Evaluate each square.',mathjax(rf'(-{a})^2={a*a}\qquad(-{b})^2={b*b}'),
            'Apply the leading minus sign and combine.',mathjax(rf'-{a*a}+{b*b}={ans}')],
            r'(-a)^2=a^2\quad\text{but}\quad -(-a)^2=-a^2')

    if mode=='exam_roots_nested':
        m=randint(2,11); n=randint(2,7)
        ans=m+n
        q=rf'\sqrt{{{m*m}}}-\sqrt[3]{{{-n*n*n}}}'
        return done(q,ans,'Evaluate the principal square root and the signed cube root before subtracting.',[
            'Find each root.',mathjax(rf'\sqrt{{{m*m}}}={m}\qquad\sqrt[3]{{{-n*n*n}}}=-{n}'),
            'Subtract the negative cube root.',mathjax(rf'{m}-(-{n})={ans}')],
            r'\sqrt{a^2}=|a|\quad\text{and}\quad\sqrt[3]{(-b)^3}=-b')

    if mode=='exam_root_product':
        m=randint(5,13); n=randint(2,5); t=randint(2,6)
        ans=m-n*t
        q=rf'\sqrt{{{m*m}}}-\sqrt{{{n*n}}}\times\sqrt[3]{{{t*t*t}}}'
        return done(q,ans,'Evaluate the roots, multiply, then subtract in BODMAS order.',[
            'Evaluate the roots.',mathjax(rf'\sqrt{{{m*m}}}={m},\ \sqrt{{{n*n}}}={n},\ \sqrt[3]{{{t*t*t}}}={t}'),
            'Multiply before subtracting.',mathjax(rf'{m}-{n}\times{t}={m}-{n*t}={ans}')])

    if mode=='exam_fraction_product':
        den=randint(3,8); quotient=randint(-7,-2)
        numerator=den*quotient
        factor=-randint(2,6)
        coefficient=-randint(2,5)
        inside=randint(2,8)
        correction=numerator-coefficient*inside
        # Numerator shows multiplication followed by addition/subtraction.
        q=rf'\dfrac{{{coefficient}({inside})+({correction})}}{{{den+4}+(-4)}}\times({factor})'
        ans=quotient*factor
        return done(q,ans,'Calculate the numerator and denominator separately, simplify the fraction, then multiply.',[
            'Evaluate the numerator.',mathjax(rf'{coefficient}\times{inside}+({correction})={numerator}'),
            'Evaluate the denominator.',mathjax(rf'{den+4}+(-4)={den}'),
            'Divide, then multiply.',mathjax(rf'\dfrac{{{numerator}}}{{{den}}}\times({factor})=({quotient})\times({factor})={ans}')])

    if mode=='exam_fraction_bracket':
        den=randint(2,8)
        quotient=randint(2,9)
        factor=-randint(2,7)
        numerator=den*quotient
        x=randint(3,10)
        y=numerator-x
        sign = f'+{y}' if y >= 0 else str(y)
        q=rf'\dfrac{{({x}{sign})}}{{{den+3}-3}}\times({factor})'
        ans=quotient*factor
        return done(q,ans,'Evaluate each bracket, divide the numerator by the denominator and apply the negative multiplier.',[
            'Simplify the numerator and denominator.', mathjax(rf'{x}+{y}={numerator}\qquad {den+3}-3={den}'),
            'Calculate the quotient.',mathjax(rf'\dfrac{{{numerator}}}{{{den}}}={quotient}'),
            'Multiply by the negative factor.',mathjax(rf'{quotient}\times({factor})={ans}')])

    if mode=='exam_division_power':
        num=randint(2,8)
        den=randint(2,6)
        power=num*den
        k=randint(2,5)
        ans=-num+k*k
        q=rf'\dfrac{{-({power})}}{{{den}}}+(-{k})^2'
        return done(q,ans,'Calculate division and the square separately, then add.',[
            'Divide the negative number by the positive number.',mathjax(rf'\dfrac{{-{power}}}{{{den}}}=-{num}'),
            'Square the negative integer.',mathjax(rf'(-{k})^2={k*k}'),
            'Add the results.',mathjax(rf'-{num}+{k*k}={ans}')])

    if mode=='exam_roots_fraction':
        root=randint(3,11)
        den=randint(2,7)
        cube=randint(2,7)
        square1=root*root*den
        ans=root+cube
        q=rf'\sqrt{{\dfrac{{{square1}}}{{{den}}}}}-\sqrt[3]{{{-cube*cube*cube}}}'
        return done(q,ans,'Divide inside the square root, evaluate both roots, and subtract the negative cube root.',[
            'Simplify the fraction under the square root.',mathjax(rf'\dfrac{{{square1}}}{{{den}}}={root*root}'),
            'Evaluate the square and cube roots.',mathjax(rf'\sqrt{{{root*root}}}={root}\qquad\sqrt[3]{{{-cube*cube*cube}}}=-{cube}'),
            'Subtract the negative.',mathjax(rf'{root}-(-{cube})={ans}')])

    if mode=='exam_powers_order':
        square=randint(2,6); cube=randint(2,4); root=randint(3,10)
        ans=root+square*square-cube*cube*cube
        q=rf'\sqrt{{{root*root}}}+{square}^2-{cube}^3'
        return done(q,ans,'Calculate the square root and powers before combining the terms.',[
            'Evaluate the root and powers.',mathjax(rf'\sqrt{{{root*root}}}={root},\quad {square}^2={square*square},\quad {cube}^3={cube*cube*cube}'),
            'Add and subtract.',mathjax(rf'{root}+{square*square}-{cube*cube*cube}={ans}')])

    if mode=='exam_negative_brackets':
        m=randint(3,8); n=randint(3,9); k=randint(2,7)
        first=m*(-n+k)
        second=-n*(-m)
        ans=first-second
        q=rf'{m}((-{n})+{k})-(-{n})\times(-{m})'
        return done(q,ans,'First simplify the bracket and multiply. Then subtract the product of two negative numbers.',[
            'Simplify the bracket.',mathjax(rf'(-{n})+{k}={-n+k}'),
            'Multiply each part.',mathjax(rf'{m}\times({-n+k})={first}\qquad(-{n})(-{m})={second}'),
            'Subtract the two results.',mathjax(rf'{first}-{second}={ans}')])

    raise ValueError(f'Unknown exam-style question structure: {mode}')

def _word_problem(mode, level):
    """Distinct real-world reasoning families; each gives its own numerical working."""
    def story(lines, answer, reason, calculations, hint, formula='None.'):
        # Keep prose in its own MathJax text rows; question numbers are not reused as templates.
        q = r'\begin{array}{l}' + r'\\'.join(r'\text{' + line + '}' for line in lines) + r'\end{array}'
        steps = []
        for description, expression in calculations:
            steps.extend([description, mathjax(expression)])
        return _math(q, answer, reason, steps, formula,
                     'Solve the word problem:', hint)

    a=randint(4,17); b=randint(2,10); c=randint(2,8)

    if mode=='age_years_ago':
        age=randint(13,17); years=randint(3,9)
        return story([f'A learner is {age} years old today.',f'How old was the learner {years} years ago?'],age-years,
            'Move backwards on the age timeline by subtracting the number of years.',
            [('Subtract the years that have passed.',rf'{age}-{years}={age-years}')],
            'A past age is less than the present age.')
    if mode=='age_years_ahead':
        age=randint(12,17); target=randint(age+3,24)
        return story([f'Tumi is {age} years old.',f'How many years until Tumi turns {target}?'],target-age,
            'Find the difference between the future age and present age.',
            [('Subtract the current age from the target age.',rf'{target}-{age}={target-age}')],
            'Count forwards from the present age to the target.')
    if mode=='shop_change':
        price=randint(24,89); paid=price+randint(11,58)
        return story([f'A customer buys a notebook for R{price} and pays R{paid}.', 'How much change should the customer receive?'],paid-price,
            'Change is the amount paid minus the cost of the item.',
            [('Subtract the price from the money paid.',rf'{paid}-{price}={paid-price}')],
            'The change must be less than the amount paid.')
    if mode=='shop_return':
        initial=randint(34,98); cost=randint(12,30); refund=randint(4,cost-1)
        return story([f'Zanele has R{initial}. She spends R{cost} at a shop.',f'The shop refunds R{refund}. How much money does she have?'],initial-cost+refund,
            'A purchase decreases money while a refund increases it.',
            [('Subtract the purchase.',rf'{initial}-{cost}={initial-cost}'),('Add the refund.',rf'{initial-cost}+{refund}={initial-cost+refund}')],
            'Represent spending as negative and a refund as positive.')
    if mode=='shop_shortfall':
        cash=randint(28,80); cost=cash+randint(8,35)
        return story([f'Karabo has R{cash}, but a pair of shoes costs R{cost}.', 'How much more money does Karabo need?'],cost-cash,
            'A shortfall is the amount still needed to reach the price.',
            [('Subtract available cash from the price.',rf'{cost}-{cash}={cost-cash}')],
            'Compare what is needed with what is available.')
    if mode=='stock_delivery':
        stock=randint(25,86); boxes=randint(2,6); per=randint(4,11)
        return story([f'A shop has {stock} juice bottles.',f'It receives {boxes} boxes with {per} bottles each. Find the new stock.'],stock+boxes*per,
            'First find how many bottles arrive, then add them to the stock.',
            [('Find the number of bottles delivered.',rf'{boxes}\times{per}={boxes*per}'),('Add the delivery to the existing stock.',rf'{stock}+{boxes*per}={stock+boxes*per}')],
            'Multiply boxes by bottles per box before adding.')
    if mode=='stock_sales':
        stock=randint(65,145); sold=randint(12,stock-10)
        return story([f'A market stall begins with {stock} oranges.',f'{sold} oranges are sold. How many remain?'],stock-sold,
            'Items sold are removed from the starting quantity.',
            [('Subtract the items sold.',rf'{stock}-{sold}={stock-sold}')],
            'The number remaining is less than the starting stock.')
    if mode=='stock_returns':
        sold=randint(25,65); ret=randint(4,15)
        return story([f'A shop sells {sold} shirts.',f'{ret} are returned. How many net shirts were sold?'],sold-ret,
            'Returns cancel some of the sales, so subtract the returns.',
            [('Find the net number of sales.',rf'{sold}-{ret}={sold-ret}')],
            'Net sales count only items not returned.')
    if mode=='savings_goal':
        current=randint(45,130); goal=current+randint(35,100)
        return story([f'Sipho has saved R{current} for a bicycle.',f'The target is R{goal}. How much more must Sipho save?'],goal-current,
            'The savings gap is the difference between the target and the amount saved.',
            [('Subtract the amount already saved.',rf'{goal}-{current}={goal-current}')],
            'Find the amount needed to reach the target.')
    if mode=='debt_payment':
        debt=randint(30,95); payment=randint(8,debt-4)
        return story([f'An account is R{debt} in debt.',f'R{payment} is paid towards the debt. Give the new signed balance.'], -debt+payment,
            'A debt is represented by a negative balance. A payment raises that balance.',
            [('Represent the debt and payment using integers.',rf'(-{debt})+{payment}={-debt+payment}')],
            'Start at a negative amount and move towards zero.')
    if mode=='bank_balance':
        balance=-randint(12,65); deposit=randint(5,110)
        return story([f'A bank account balance is R{balance}.',f'R{deposit} is deposited. Find the new signed balance.'],balance+deposit,
            'A deposit is a positive change to the existing negative balance.',
            [('Add the deposit to the signed balance.',rf'({balance})+{deposit}={balance+deposit}')],
            'Depositing money increases the account balance.')
    if mode=='lift_floors':
        floor=-randint(1,5); up=randint(2,12)
        return story([f'A lift is on parking level {floor}.',f'It rises {up} floors. On which signed floor does it stop?'],floor+up,
            'Floors below ground are negative, and going up adds a positive number.',
            [('Add the number of floors travelled upwards.',rf'({floor})+{up}={floor+up}')],
            'The ground floor is 0; basements have negative numbers.')
    if mode=='temperature_change':
        first=-randint(4,13); rise=randint(3,18)
        return story([f'At dawn the temperature is {first} degrees Celsius.',f'It rises by {rise} degrees. What is the new temperature?'],first+rise,
            'A rise moves up the number line from the starting temperature.',
            [('Add the temperature increase.',rf'({first})+{rise}={first+rise}')],
            'An increase is added even if the starting value is negative.')
    if mode=='temperature_difference':
        low=-randint(5,16); high=randint(4,23)
        return story([f'The lowest temperature is {low} degrees Celsius.',f'The highest is {high} degrees. Find the total temperature range.'],high-low,
            'The range is the maximum minus the minimum temperature.',
            [('Subtract the negative minimum.',rf'{high}-({low})={high}+{-low}={high-low}')],
            'Subtracting a negative is the same as adding its opposite.')
    if mode=='sports_points':
        correct=randint(4,14); points=randint(2,5); penalty=randint(3,10)
        return story([f'A game awards {points} points per correct answer.',f'Nomsa gets {correct} correct answers and loses {penalty} points. Find her score.'],points*correct-penalty,
            'The earned points are positive and the penalty is subtracted.',
            [('Calculate the earned points.',rf'{points}\times{correct}={points*correct}'),('Subtract the penalty.',rf'{points*correct}-{penalty}={points*correct-penalty}')],
            'Find points earned before subtracting the penalty.')
    if mode=='match_goal_difference':
        scored=randint(2,8); conceded=randint(1,10)
        return story([f'A football team scores {scored} goals and concedes {conceded}.', 'What is its signed goal difference?'],scored-conceded,
            'Goal difference is the number scored minus the number conceded.',
            [('Calculate the signed difference.',rf'{scored}-{conceded}={scored-conceded}')],
            'The result may be negative if more goals are conceded.')
    if mode=='depth_change':
        depth=-randint(12,40); rises=randint(2,10)
        return story([f'A submarine is at {depth} metres relative to sea level.',f'It rises {rises} metres. What is its new signed height?'],depth+rises,
            'Positions below sea level are negative. A rise makes the height larger.',
            [('Add the rise to the signed height.',rf'({depth})+{rises}={depth+rises}')],
            'A rise moves the submarine closer to zero.')
    if mode=='height_difference':
        below=-randint(10,60); above=randint(5,100)
        return story([f'A cave floor is {below} metres relative to sea level.',f'A nearby lookout is at +{above} metres. Find the vertical distance.'],above-below,
            'The distance between heights is the higher position minus the lower.',
            [('Subtract the negative height.',rf'{above}-({below})={above}+{-below}={above-below}')],
            'The two positions lie on opposite sides of sea level.')
    if mode=='library_overdue':
        late=randint(3,11); fine=randint(2,9)
        return story([f'A library charges R{fine} for each late day.',f'A book is {late} days late. Find the signed change to the learner balance.'], -late*fine,
            'A fine decreases the learner account balance.',
            [('Multiply days by the daily fine.',rf'{late}\times{fine}={late*fine}'),('Represent the charge as a negative change.',rf'-({late*fine})={-late*fine}')],
            'A charge is money owed rather than money received.')
    if mode=='bus_passengers':
        passengers=randint(20,48); leave=randint(4,12); board=randint(5,15)
        return story([f'A bus has {passengers} passengers. {leave} get off and {board} get on.', 'How many passengers are on the bus now?'],passengers-leave+board,
            'Subtract passengers leaving and add passengers boarding.',
            [('Remove passengers who get off.',rf'{passengers}-{leave}={passengers-leave}'),('Add passengers who board.',rf'{passengers-leave}+{board}={passengers-leave+board}')],
            'Getting off is a negative change; getting on is positive.')
    if mode=='market_profit':
        cost=randint(50,180); income=randint(40,200)
        return story([f'A trader spends R{cost} on fruit and earns R{income} from sales.', 'Calculate the signed profit or loss.'],income-cost,
            'Profit or loss equals sales income less costs.',
            [('Subtract the cost from the income.',rf'{income}-{cost}={income-cost}')],
            'A negative result means a loss.')
    if mode=='phone_credit':
        credit=randint(20,75); charge=randint(5,19); topup=randint(5,25)
        return story([f'A phone has R{credit} airtime. R{charge} is used, then R{topup} is added.', 'How much airtime remains?'],credit-charge+topup,
            'Usage reduces the balance, while a top-up increases it.',
            [('Subtract the airtime used.',rf'{credit}-{charge}={credit-charge}'),('Add the top-up.',rf'{credit-charge}+{topup}={credit-charge+topup}')],
            'Treat usage as negative and top-ups as positive.')

    if mode=='age_three_people':
        mina=randint(11,15); older=randint(2,6); younger=randint(1,4)
        return story([f'Ayanda is {mina} years old. Her brother is {older} years older.',f'Her cousin is {younger} years younger than Ayanda.', 'What is the total of their three ages?'],3*mina+older-younger,
            'Find each age using the given differences, then add all three ages.',
            [('Calculate the brother age.',rf'{mina}+{older}={mina+older}'),('Calculate the cousin age.',rf'{mina}-{younger}={mina-younger}'),('Add all three ages.',rf'{mina}+{mina+older}+{mina-younger}={3*mina+older-younger}')],
            'Older means add years; younger means subtract years.')
    if mode=='age_difference_future':
        first=randint(12,18); gap=randint(3,9); years=randint(2,6)
        return story([f'Zuko is {first} years old. His sister is {gap} years older.',f'How old will his sister be after another {years} years?'],first+gap+years,
            'First find the sister current age, then increase it by the future years.',
            [('Find the current age.',rf'{first}+{gap}={first+gap}'),('Move forward the requested years.',rf'{first+gap}+{years}={first+gap+years}')],
            'Do not confuse an age gap with the passage of time.')
    if mode=='budget_multiple_items':
        cash=randint(125,260); count=randint(2,5); each=randint(12,30); fee=randint(5,15)
        return story([f'A learner has R{cash} to buy {count} books at R{each} each.',f'A delivery fee is R{fee}. How much money is left?'],cash-count*each-fee,
            'Find the total cost of all books and delivery before subtracting from the budget.',
            [('Calculate the books cost.',rf'{count}\times{each}={count*each}'),('Add delivery.',rf'{count*each}+{fee}={count*each+fee}'),('Subtract from the budget.',rf'{cash}-{count*each+fee}={cash-count*each-fee}')],
            'Multiplication comes before subtracting the cost from the budget.')
    if mode=='shop_refund_debt':
        balance=-randint(28,85); refund=randint(12,35); purchase=randint(9,30)
        return story([f'A shopper account begins at R{balance}.',f'A refund of R{refund} arrives, then a purchase of R{purchase} is charged.', 'Find the final signed balance.'],balance+refund-purchase,
            'A refund raises the balance, while a new purchase lowers it.',
            [('Add the refund.',rf'({balance})+{refund}={balance+refund}'),('Subtract the purchase.',rf'({balance+refund})-{purchase}={balance+refund-purchase}')],
            'Choose positive signs for refunds and negative signs for spending.')
    if mode=='shop_target_sales':
        needed=randint(65,130); earned=randint(10,40); days=randint(2,5); daily=randint(8,22)
        return story([f'A stall needs R{needed} to pay a supplier and already has R{earned}.',f'It earns R{daily} a day for {days} days.', 'What is the signed amount above or below the payment?'],earned+days*daily-needed,
            'Add the new earnings to existing money, then subtract the supplier payment.',
            [('Calculate new earnings.',rf'{days}\times{daily}={days*daily}'),('Find available money.',rf'{earned}+{days*daily}={earned+days*daily}'),('Compare with the amount due.',rf'{earned+days*daily}-{needed}={earned+days*daily-needed}')],
            'A negative answer means the stall is still short.')
    if mode=='stock_reverse':
        start=randint(50,130); sold=randint(12,35); arrived=randint(5,25)
        final=start-sold+arrived
        return story([f'A shop ends the day with {final} packets.',f'It sold {sold} packets and received {arrived} during the day.', 'How many packets did it have at the start?'],start,
            'Reverse the daily changes: add what was sold, then subtract what arrived.',
            [('Undo the sales.',rf'{final}+{sold}={final+sold}'),('Undo the delivery.',rf'{final+sold}-{arrived}={start}')],
            'Work backwards from the final stock.')
    if mode=='stock_damaged':
        boxes=randint(4,9); per=randint(8,16); damaged=randint(6,24); sold=randint(5,21)
        return story([f'A warehouse receives {boxes} cartons containing {per} items each.',f'{damaged} items are damaged and {sold} are sold.', 'How many usable items remain?'],boxes*per-damaged-sold,
            'First find total deliveries, then remove damaged and sold items.',
            [('Calculate the delivery total.',rf'{boxes}\times{per}={boxes*per}'),('Remove damaged items.',rf'{boxes*per}-{damaged}={boxes*per-damaged}'),('Subtract sales.',rf'{boxes*per-damaged}-{sold}={boxes*per-damaged-sold}')],
            'Both damage and sales reduce the remaining stock.')
    if mode=='stock_warehouse_transfer':
        left=randint(55,100); right=randint(25,70); moved=randint(12,24)
        return story([f'Store A has {left} boxes and Store B has {right} boxes.',f'{moved} boxes move from A to B.', 'Find the signed difference: Store A stock minus Store B stock.'],(left-moved)-(right+moved),
            'A transfer decreases one store and increases the other by the same amount.',
            [('Calculate Store A remaining stock.',rf'{left}-{moved}={left-moved}'),('Calculate Store B new stock.',rf'{right}+{moved}={right+moved}'),('Find the signed difference.',rf'{left-moved}-{right+moved}={(left-moved)-(right+moved)}')],
            'The total across both shops is unchanged after a transfer.')
    if mode=='savings_reverse':
        start=randint(35,95); weekly=randint(8,18); weeks=randint(3,7)
        total=start+weekly*weeks
        return story([f'After saving R{weekly} each week for {weeks} weeks, a learner has R{total}.', 'How much did the learner have before saving began?'],start,
            'Subtract the total new savings from the final amount.',
            [('Calculate savings during the weeks.',rf'{weekly}\times{weeks}={weekly*weeks}'),('Subtract this from the final amount.',rf'{total}-{weekly*weeks}={start}')],
            'A reverse problem begins with the final amount.')
    if mode=='debt_sequence':
        debt=randint(40,110); payment=randint(18,50); added=randint(11,35)
        return story([f'A person owes R{debt}. They pay R{payment}, then borrow another R{added}.', 'What is the signed final balance?'], -debt+payment-added,
            'The initial debt and new borrowing are negative; paying debt is positive.',
            [('Begin with the negative debt.',rf'-{debt}+{payment}={-debt+payment}'),('Subtract the new loan.',rf'({-debt+payment})-{added}={-debt+payment-added}')],
            'Paying debt increases a negative balance; borrowing decreases it.')
    if mode=='bank_fee_balance':
        balance=randint(-45,100); income=randint(25,75); fee=randint(5,18); transfer=randint(20,65)
        return story([f'A bank account starts at R{balance} and receives R{income}.',f'The bank charges R{fee}; then R{transfer} is transferred out.', 'What is the final signed balance?'],balance+income-fee-transfer,
            'Money coming in is added, and both the fee and transfer are subtracted.',
            [('Add the deposit.',rf'({balance})+{income}={balance+income}'),('Deduct the bank fee.',rf'{balance+income}-{fee}={balance+income-fee}'),('Deduct the transfer.',rf'({balance+income-fee})-{transfer}={balance+income-fee-transfer}')],
            'Use a positive sign for deposits and negative for deductions.')
    if mode=='lift_reverse':
        start=randint(-4,7); down=randint(5,12); final=start-down
        return story([f'A lift goes down {down} floors and stops on floor {final}.', 'Which floor did it start on?'],start,
            'Undo a downward movement by adding the number of floors descended.',
            [('Work backwards from the final floor.',rf'({final})+{down}={start}')],
            'The starting floor must be higher than the final floor.')
    if mode=='lift_multi_stage':
        start=-randint(2,5); up=randint(7,12); down=randint(2,9)
        return story([f'A lift begins on floor {start}, rises {up} floors, then falls {down}.', 'On which signed floor does it finish?'],start+up-down,
            'Upward travel adds floors and downward travel subtracts floors.',
            [('Move upwards.',rf'({start})+{up}={start+up}'),('Then move downwards.',rf'({start+up})-{down}={start+up-down}')],
            'Follow the movements in order.')
    if mode=='temperature_reverse':
        begin=-randint(7,20); fall=randint(3,13); final=begin-fall
        return story([f'The temperature falls {fall} degrees Celsius and ends at {final}.', 'What was the temperature before the fall?'],begin,
            'Reverse the fall by adding its size to the final temperature.',
            [('Undo the negative change.',rf'({final})+{fall}={begin}')],
            'Work backwards from the ending temperature.')
    if mode=='temperature_change_combination':
        start=-randint(4,19); rise=randint(5,18); fall=randint(3,12)
        return story([f'At midnight it is {start} degrees Celsius.',f'The temperature rises {rise} degrees, then falls {fall} degrees.', 'Find the final signed temperature.'],start+rise-fall,
            'An increase is added and a decrease is subtracted.',
            [('Calculate the rise.',rf'({start})+{rise}={start+rise}'),('Then calculate the fall.',rf'({start+rise})-{fall}={start+rise-fall}')],
            'An initial negative temperature must retain its sign.')
    if mode=='sports_signed_scoring':
        wins=randint(4,9); winpts=randint(3,6); mistakes=randint(2,5); penalty=randint(2,4)
        return story([f'A maths contest awards {winpts} points for a correct answer.',f'It deducts {penalty} for an error. A learner has {wins} correct and {mistakes} incorrect.', 'What is the final score?'],wins*winpts-mistakes*penalty,
            'Earned points are positive and penalties are negative.',
            [('Calculate earned points.',rf'{wins}\times{winpts}={wins*winpts}'),('Calculate total deductions.',rf'{mistakes}\times{penalty}={mistakes*penalty}'),('Combine them.',rf'{wins*winpts}-{mistakes*penalty}={wins*winpts-mistakes*penalty}')],
            'Multiply each number of answers by its points value first.')
    if mode=='league_points':
        wins=randint(3,9); draws=randint(1,5); penalties=randint(2,8)
        return story([f'A club wins {wins} matches worth 3 points each and draws {draws} matches.',f'Each draw earns 1 point. The club loses {penalties} penalty points.', 'Calculate the league points total.'],3*wins+draws-penalties,
            'Add points for wins and draws, then subtract the points penalty.',
            [('Points for wins.',rf'3\times{wins}={3*wins}'),('Add the points from draws.',rf'{3*wins}+{draws}={3*wins+draws}'),('Subtract the penalty.',rf'{3*wins+draws}-{penalties}={3*wins+draws-penalties}')],
            'Wins and draws earn different numbers of points.')
    if mode=='depth_comparison':
        deep=-randint(25,50); shallow=-randint(5,20)
        return story([f'A diver is at {deep} m and another at {shallow} m.', 'How many metres apart are they vertically?'],abs(deep-shallow),
            'Vertical distance is the positive difference between the two signed heights.',
            [('Subtract the depths.',rf'({shallow})-({deep})={shallow-deep}')],
            'Compare their positions on the number line.')
    if mode=='sea_level_round_trip':
        start=-randint(10,30); down=randint(8,19); up=randint(16,39)
        return story([f'A research robot begins at {start} m, dives {down} m, then rises {up} m.', 'Give its final signed height relative to sea level.'],start-down+up,
            'A dive is a negative change and a rise is a positive change.',
            [('Calculate the dive.',rf'({start})-{down}={start-down}'),('Add the rise.',rf'({start-down})+{up}={start-down+up}')],
            'Keep track of whether the robot is above or below zero.')
    if mode=='distance_reverse':
        position=-randint(5,25); backward=randint(10,30); forward=randint(5,20)
        final=position-backward+forward
        return story([f'After moving {backward} steps left and {forward} steps right,',f'a person stands at position {final} on a number line.', 'What was the starting signed position?'],position,
            'Undo the last movement first, then undo the earlier movement.',
            [('Undo the movement right.',rf'({final})-{forward}={final-forward}'),('Undo the movement left.',rf'({final-forward})+{backward}={position}')],
            'Reverse changes using opposite signs and reverse order.')
    if mode=='event_ticket_balance':
        tickets=randint(14,28); price=randint(12,25); costs=randint(250,490)
        return story([f'A school concert sells {tickets} tickets at R{price} each.',f'Its expenses are R{costs}. Calculate the signed profit or loss.'],tickets*price-costs,
            'Find all ticket income and subtract the expenses.',
            [('Calculate ticket revenue.',rf'{tickets}\times{price}={tickets*price}'),('Subtract total expenses.',rf'{tickets*price}-{costs}={tickets*price-costs}')],
            'If expenses exceed revenue, the result must be negative.')
    if mode=='small_business_profit':
        bought=randint(7,15); cost=randint(8,17); sold=randint(4,bought); saleprice=randint(13,27)
        return story([f'A seller buys {bought} items at R{cost} each.',f'They sell {sold} items for R{saleprice} each. Find signed cash profit or loss.'],sold*saleprice-bought*cost,
            'Count all purchase costs and compare them with sales revenue so far.',
            [('Calculate the full purchase cost.',rf'{bought}\times{cost}={bought*cost}'),('Calculate sales revenue.',rf'{sold}\times{saleprice}={sold*saleprice}'),('Find the difference.',rf'{sold*saleprice}-{bought*cost}={sold*saleprice-bought*cost}')],
            'This asks about cash profit so far, not the value of unsold goods.')
    if mode=='inventory_stocktake':
        listed=randint(65,140); found=listed+randint(-22,14)
        return story([f'A shop records {listed} items on its stock list, but counts {found} items.', 'Calculate the signed stock adjustment needed.'],found-listed,
            'An adjustment is the physical stock minus the recorded stock.',
            [('Find the stock difference.',rf'{found}-{listed}={found-listed}')],
            'A negative adjustment means fewer items than recorded.')
    if mode=='multi_person_gifts':
        first=randint(20,65); second=randint(15,45); spend=randint(30,100)
        return story([f'Lerato contributes R{first} and her friend contributes R{second} for a gift.',f'They spend R{spend}. Find the signed money left or still needed.'],first+second-spend,
            'Add both contributions, then subtract the amount spent.',
            [('Combine the contributions.',rf'{first}+{second}={first+second}'),('Subtract the cost.',rf'{first+second}-{spend}={first+second-spend}')],
            'A negative amount means their contributions were not enough.')
    raise ValueError(f'Unknown Grade 9 integer word-problem family: {mode}')

def _build(skill, mode, level):
    if mode.startswith("exam_"):
        return _exam_build(mode)
    advanced=level=='advanced'
    a=randint(3,25); b=randint(3,17); c=randint(2,9)
    neg=-a; negb=-b
    def result(q, ans, why, lines, rule='None.', instruction='Calculate:', hint='Use the correct integer sign rule.'):
        return _math(q,ans,why,lines,rule,instruction,hint)
    if skill=='Properties of Integers':
        if mode=='additive_inverse':
            q=rf'{a}+x=0'; v=-a
            return result(q,v,'An integer and its additive inverse have sum zero.', ['An opposite pair adds to zero.',mathjax(rf'{a}+({v})=0')],r'a+(-a)=0','Find the missing integer:')
        if mode=='zero_identity':
            q=rf'{neg}+0'; return result(q,neg,'Adding zero leaves the integer unchanged.',['Apply the additive identity.',mathjax(rf'{neg}+0={neg}')],r'a+0=a')
        if mode=='multiplicative_identity':
            q=rf'{neg}\times1';return result(q,neg,'Multiplying by one leaves the integer unchanged.',['Apply the multiplicative identity.',mathjax(rf'{neg}\times1={neg}')],r'a\times1=a')
        if mode=='commutative_add':
            q=rf'{neg}+{b}={b}+x';return result(q,neg,'Changing the order of the two addends does not change their sum.',['Match the addends on both sides.',mathjax(rf'{neg}+{b}={b}+({neg})')],r'a+b=b+a','Find the missing integer:')
        if mode=='associative_add':
            q=rf'({neg}+{b})+{c}={neg}+(x+{c})';return result(q,b,'Regrouping three addends does not change their sum.',['The middle addend remains the same.',mathjax(rf'({neg}+{b})+{c}={neg}+({b}+{c})')],r'(a+b)+c=a+(b+c)','Find the missing integer:')
        if mode=='distributive':
            q=rf'{c}({a}+{b})'; v=c*(a+b)
            return result(q,v,'Multiply the outside number by each term inside the brackets.',['Expand the brackets.',mathjax(rf'{c}({a}+{b})={c}\times{a}+{c}\times{b}'),'Multiply, then add.',mathjax(rf'={c*a}+{c*b}={v}')],r'a(b+c)=ab+ac')
        if mode=='subtract_negative':
            q=rf'{a}-({negb})';v=a+b
            return result(q,v,'Subtracting a negative is equivalent to adding a positive.',['Change subtraction of a negative into addition.',mathjax(rf'{a}-({negb})={a}+{b}={v}')],r'a-(-b)=a+b')
        if mode=='missing_property':
            q=rf'{neg}+{b}={b}+x';return result(q,neg,'Use the commutative property of addition to rearrange the numbers.',['Write the second addend first.',mathjax(rf'{neg}+{b}={b}+({neg})')],r'a+b=b+a','Find x:')
        if mode=='distributive_missing':
            q=rf'{c}({a}+x)={c*a}+{c*b}';return result(q,b,'The distributive property multiplies each bracket term by the same outside number.',['Compare the two expanded terms.',mathjax(rf'{c}({a}+{b})={c*a}+{c*b}')],r'a(b+c)=ab+ac','Find x:')
        if mode=='inverse_nested':
            q=rf'{a}+(x+({neg}))={b}';return result(q,b,'The opposite terms cancel, leaving the missing integer.',['Combine the opposite terms.',mathjax(rf'{a}+({b}+({neg}))={b}')],r'a+(-a)=0','Find x:')
        if mode=='property_counterexample':
            q=rf'{a}-({negb})';v=a+b
            return result(q,v,'Subtraction is not commutative; changing the order of terms changes the expression.',['Subtracting a negative means adding.',mathjax(rf'{a}-({negb})={a}+{b}={v}')],r'a-(-b)=a+b','Calculate and check the sign:')
        if mode=='factor_distribute':
            q=rf'{c}\times({neg}+{b})';v=c*(-a+b)
            return result(q,v,'Distribute the positive factor over one negative and one positive term.',['Multiply each term.',mathjax(rf'{c}({neg}+{b})=({-c*a})+{c*b}'),'Add the signed terms.',mathjax(rf'={v}')],r'a(b+c)=ab+ac')
        if mode=='inverse_equation':
            q=rf'{neg}+x={b}-{a}';return result(q,b,'Adding the inverse of a negative integer cancels it.',['Add the opposite integer to both sides.',mathjax(rf'x={b}-{a}+{a}={b}')],r'a+(-a)=0','Solve for x:')
        if mode=='zero_product':
            q=rf'({neg}+{a})\times({b}+{c})';return result(q,0,'A product containing zero is zero.',['Simplify the first bracket.',mathjax(rf'({neg}+{a})\times({b}+{c})=0\times({b+c})=0')],r'0\times a=0')
    if skill=='Addition and Subtraction':
        if mode=='add_opposites': q=rf'{neg}+{b}';v=-a+b
        elif mode=='subtract_negative':q=rf'{negb}-({neg})';v=-b+a
        elif mode=='mixed_three':q=rf'{a}+({negb})-({neg})';v=a-b+a
        elif mode=='inverse_distance':q=rf'{a}-({neg})';v=2*a
        elif mode=='negative_sum':q=rf'{neg}+({negb})';v=-a-b
        elif mode=='difference_of_negatives':q=rf'{neg}-({negb})';v=-a+b
        elif mode=='nested_subtraction':q=rf'{neg}-({b}-({neg}))';v=-a-(b+a)
        elif mode=='missing_addend':q=rf'{neg}+x={b}';v=a+b
        elif mode=='missing_subtrahend':q=rf'{a}-x={neg}';v=2*a
        elif mode=='difference_compare':q=rf'{neg}-({negb})';v=-a+b
        elif mode=='balanced_sum':q=rf'{neg}+{b}+{a}+({negb})+{c}';v=c
        elif mode=='bracketed_sum':q=rf'({neg}+{b})-({negb}+{c})';v=-a+2*b-c
        else:q=rf'-({neg}+{b})+{c}';v=a-b+c
        missing='x' in q
        if missing:
            return result(q,v,'Use an inverse operation to isolate x.',['Undo the addition or subtraction.',mathjax(rf'x={v}'),'Verify by substitution.',mathjax(q.replace('x',f'({v})'))],r'\text{Use inverse operations.}','Solve for x:')
        return result(q,v,'Work from the innermost brackets and apply integer sign rules.',['Simplify the signed additions and subtractions.',mathjax(rf'{q}={v}')],r'a-(-b)=a+b')
    if skill=='Multiplication and Division':
        if mode=='negative_product': q=rf'{neg}\times{b}';v=-a*b
        elif mode=='two_negatives':q=rf'{neg}\times({negb})';v=a*b
        elif mode=='negative_quotient':q=rf'{-a*b}\div{b}';v=-a
        elif mode=='repeated_addition':q='+'.join([f'({neg})']*c);v=-a*c
        elif mode=='sign_count':q=rf'({neg})\times({negb})\times(-{c})';v=-a*b*c
        elif mode=='missing_factor':q=rf'{neg}\times x={-a*b}';v=b
        elif mode=='product_quotient':q=rf'({neg}\times{b})\div({-c})';v=a*b//c if (a*b)%c==0 else None
        elif mode=='missing_divisor':q=rf'{-a*b}\div x={neg}';v=b
        elif mode=='sign_chain':q=rf'({neg})\times({negb})\times({-c})\div{b}';v=-a*c
        elif mode=='equal_products':q=rf'{neg}\times{b}=x\times{a}';v=-b
        elif mode=='multi_factor':q=rf'{neg}\times({negb})\times{c}';v=a*b*c
        else:q=rf'x\times({negb})={a*b}';v=-a
        if v is None:
            q=rf'({-c*b}\times{a})\div({-c})';v=a*b
        if 'x' in q.replace(r'\times', ''):
            return result(q,v,'Undo multiplication or division to isolate the missing integer.',['Divide or multiply both sides by the relevant integer.',mathjax(rf'x={v}'),'Check by substitution.',mathjax(q.replace('x',f'({v})'))],r'a\div b=c\iff a=bc','Find the missing integer:')
        return result(q,v,'Two negative factors give a positive product; one negative factor gives a negative product.',['Apply the multiplication/division sign rules.',mathjax(rf'{q}={v}')],r'(-a)(-b)=ab')
    if skill=='Combined Operations':
        if mode=='multiply_then_add':q=rf'{a}+({negb})\times{c}';v=a-b*c
        elif mode=='bracket_then_multiply':q=rf'{c}\times({a}+({negb}))';v=c*(a-b)
        elif mode=='divide_then_subtract':q=rf'{a*b}\div({negb})-{c}';v=-a-c
        elif mode=='distribute_negatives':q=rf'({neg})({b}+({-c}))';v=-a*(b-c)
        elif mode=='zero_bracket':q=rf'{a}-({b}+{c})\times0';v=a
        elif mode=='negative_brackets':q=rf'({neg})\times({b}-{a})';v=-a*(b-a)
        elif mode=='double_bracket':q=rf'{c}({a}-{b})+{b}({neg}+{c})';v=c*(a-b)+b*(-a+c)
        elif mode=='mixed_quotients':q=rf'{-a*b}\div{b}+{c*a}\div({-c})';v=-2*a
        elif mode=='product_sum':q=rf'{neg}\times({b}+{c})-({negb})\times{c}';v=-a*(b+c)+b*c
        elif mode=='multiple_operations':q=rf'{a}-{b}\times({-c})+({neg})';v=b*c
        elif mode=='nested_bodmas':q=rf'{c}({b}-({a}+({negb})))';v=c*(2*b-a)
        else:q=rf'{neg}({b}+{c})-({neg}\times{b}+{neg}\times{c})';v=0
        detail = ['Identify which brackets, products and quotients must be calculated first.']
        if mode=='multiply_then_add': detail += [mathjax(rf'{a}+({-b*c})'), 'Add the signed terms.']
        elif mode=='bracket_then_multiply': detail += [mathjax(rf'{c}\times({a-b})'), 'Multiply the bracket result.']
        elif mode=='divide_then_subtract': detail += [mathjax(rf'{-a}-{c}'), 'Subtract the remaining number.']
        elif mode=='distribute_negatives': detail += [mathjax(rf'({neg})\times({b-c})'), 'Multiply the simplified bracket.']
        elif mode=='zero_bracket': detail += [mathjax(rf'{a}-0'), 'Any number multiplied by zero is zero.']
        elif mode=='negative_brackets': detail += [mathjax(rf'({neg})\times({b-a})'), 'Apply the multiplication sign rule.']
        elif mode=='double_bracket': detail += [mathjax(rf'{c*(a-b)}+({b*(-a+c)})'), 'Add the two results.']
        elif mode=='mixed_quotients': detail += [mathjax(rf'({-a})+({-a})'), 'Add the two quotients.']
        elif mode=='product_sum': detail += [mathjax(rf'({-a*(b+c)})-({-b*c})'), 'Subtract the signed product.']
        elif mode=='multiple_operations': detail += [mathjax(rf'{a}+{b*c}+({neg})'), 'Add like signed terms.']
        elif mode=='nested_bodmas': detail += [mathjax(rf'{c}({b}-({a-b}))'), 'Simplify the remaining bracket.']
        else: detail += ['Expand the brackets in both expressions and compare the results.']
        detail += [mathjax(rf'= {v}')]
        return result(q,v,'Apply BODMAS: brackets first, then multiplication or division, then addition or subtraction.',detail,r'\text{BODMAS}')
    if skill=='Powers and Roots':
        square=choice([4,9,16,25,36,49,64,81,100]);root=isqrt(square)
        if mode=='negative_square':q=rf'-({c}^2)';v=-(c*c)
        elif mode=='square_negative':q=rf'(-{c})^2';v=c*c
        elif mode=='cube_negative':q=rf'(-{c})^3';v=-(c**3)
        elif mode=='square_root_difference':q=rf'\sqrt{{{square}}}-\sqrt{{{(root-1)**2}}}';v=1
        elif mode=='cube_root':q=rf'\sqrt[3]{{{-c**3}}}';v=-c
        elif mode=='sum_of_powers':q=rf'{c}^2-({b})^2';v=c*c-b*b
        elif mode=='opposite_squares':q=rf'(-{c})^2-({c}^2)';v=0
        elif mode=='powers_roots_mix':q=rf'\sqrt{{{square}}}\times(-{c})+({b})^2';v=-root*c+b*b
        elif mode=='negative_of_power':q=rf'-(-{c})^2+(-{b})^3';v=-c*c-b**3
        elif mode=='cube_root_expression':q=rf'\sqrt[3]{{{-c**3}}}+\sqrt{{{square}}}';v=-c+root
        elif mode=='zero_exponent_context':q=rf'(-{c})^2-(-{c})^2';v=0
        else:q=rf'(-({c}^2))\times(-1)';v=c*c
        detail=['Calculate each power or root separately. Remember that brackets change which number is squared.']
        if mode=='negative_square':detail += [mathjax(rf'-({c*c})')]
        elif mode=='square_negative':detail += [mathjax(rf'(-{c})\times(-{c})')]
        elif mode=='cube_negative':detail += [mathjax(rf'(-{c})\times(-{c})\times(-{c})')]
        elif mode=='square_root_difference':detail += [mathjax(rf'{root}-({root-1})')]
        elif mode=='cube_root':detail += [mathjax(rf'\sqrt[3]{{{-c**3}}}=-{c}')]
        elif mode=='sum_of_powers':detail += [mathjax(rf'{c*c}-{b*b}')]
        elif mode=='opposite_squares':detail += [mathjax(rf'{c*c}-{c*c}')]
        elif mode=='powers_roots_mix':detail += [mathjax(rf'{root}\times(-{c})+{b*b}')]
        elif mode=='negative_of_power':detail += [mathjax(rf'-{c*c}+({-b**3})')]
        elif mode=='cube_root_expression':detail += [mathjax(rf'({-c})+{root}')]
        elif mode=='zero_exponent_context':detail += [mathjax(rf'{c*c}-{c*c}')]
        else:detail += [mathjax(rf'(-{c*c})\times(-1)')]
        detail += ['Combine the evaluated terms.',mathjax(rf'= {v}')]
        return result(q,v,'A minus sign outside a power differs from a negative base inside brackets. Use principal square roots.',detail,r'(-a)^2=a^2\quad\text{but}\quad -a^2=-(a^2)')
    if skill=='Missing Values and Equations':
        x=randint(-12,12)
        if mode=='addition_equation':q=rf'x+({neg})={x-a}'
        elif mode=='subtraction_equation':q=rf'{a}-x={a-x}'
        elif mode=='multiplication_equation':q=rf'{neg}\times x={-a*x}'
        elif mode=='divide_equation':q=rf'{c}\times x={c*x}'
        elif mode=='inverse_equation':q=rf'x-({negb})={x+b}'
        elif mode=='two_step_equation':q=rf'{c}x-{b}={c*x-b}'
        elif mode=='bracket_equation':q=rf'{c}(x+({negb}))={c*(x-b)}'
        elif mode=='both_sides':q=rf'{c}x+{a}=({c+1})x+({a-x})'
        elif mode=='negative_coefficient':q=rf'{-c}x+{a}={-c*x+a}'
        elif mode=='difference_equation':q=rf'{a}-({c}x+{b})={a-(c*x+b)}'
        else:q=rf'{c}(x+{b})-{a}={c*(x+b)-a}'
        return result(q,x,'Undo the operations in reverse order and isolate x.',['Use inverse operations and simplify the equation.',mathjax(rf'x={x}'),'Substitute the answer into the original equation to verify it.',mathjax(q.replace('x',f'({x})'))],r'\text{Use inverse operations.}','Solve for x:')
    if skill=='Solving Problems with Integers':
        return _word_problem(mode, level)
    raise ValueError(f'No question family for {skill}/{mode}')

def generate(level, skill, question_type=None, topic='Integers'):
    if topic not in TOPICS or skill not in TOPICS[topic]:
        raise ValueError('Unsupported Grade 9 Term 1 topic or subtopic.')
    if level not in ('foundation','advanced') or question_type not in (None,'text','mcq'):
        raise ValueError('Unsupported practice level or question type.')
    mode=_mode(skill, level)
    question,instruction,value,formula,reason,steps,hint=_build(skill,mode,level)
    answer=str(value)
    private={
        'answer':answer,
        'answer_mathjax':mathjax(answer),
        'solution':sections(question,formula,reason,steps,answer),
    }
    kind='integer'
    if question_type=='mcq':
        # Exactly one mathematically correct choice, with five distinct distractors.
        distractors=[]
        for offset in (1,-1,2,-2,3,-3,4,-4,5,-5,7,-7,10,-10,12,-12):
            candidate=value+offset
            if candidate!=value and candidate not in distractors:distractors.append(candidate)
        if -value!=value and -value not in distractors:distractors.append(-value)
        candidates=[value]+sample(distractors,5)
        shuffle(candidates)
        private['mcq_options']=[{'value':'ABCDEF'[i],'mathjax':mathjax(str(n))} for i,n in enumerate(candidates)]
        private['correct_choice']='ABCDEF'[candidates.index(value)]
        kind='mcq'
    return question,instruction,kind,value,private,hint
