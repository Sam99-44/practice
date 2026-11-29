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
   'foundation':['temperature_change','bank_balance','lift_floors','scores','depth_change','temperature_difference'],
   'advanced':['temperature_reverse','account_sequence','lift_reverse','signed_scoring','depth_comparison','change_combination']},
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
        if mode=='temperature_change':q=rf'\text{{Temperature is {neg}^\circ C and rises by {b}^\circ C. What is the final temperature?}}';v=-a+b
        elif mode=='bank_balance':q=rf'\text{{A bank balance is R{neg}. A deposit of R{b} is made. Find the new balance.}}';v=-a+b
        elif mode=='lift_floors':q=rf'\text{{A lift begins at floor {neg} and moves up {b} floors. Which floor does it reach?}}';v=-a+b
        elif mode=='scores':q=rf'\text{{A team loses {a} points and then earns {b} points. Find its net change.}}';v=-a+b
        elif mode=='depth_change':q=rf'\text{{A diver is {a} m below sea level and ascends {b} m. Give the new signed depth.}}';v=-a+b
        elif mode=='temperature_difference':q=rf'\text{{The minimum temperature is {neg}^\circ C and maximum is {b}^\circ C. Find the difference.}}';v=a+b
        elif mode=='temperature_reverse':q=rf'\text{{After a rise of {b}^\circ C the temperature is {neg}^\circ C. What was the starting temperature?}}';v=-a-b
        elif mode=='account_sequence':q=rf'\text{{An account starts at R{neg}, is debited R{b}, and then credited R{a}. Find the final balance.}}';v=-b
        elif mode=='lift_reverse':q=rf'\text{{A lift goes down {b} floors and ends on floor {neg}. What floor did it start on?}}';v=-a+b
        elif mode=='signed_scoring':q=rf'\text{{A quiz gives {c} points per correct answer and deducts {b} for one incorrect answer. Find the score for {a} correct and one incorrect.}}';v=c*a-b
        elif mode=='depth_comparison':q=rf'\text{{One diver is at {-a} m and another at {-b} m. Find their vertical separation in metres.}}';v=abs(a-b)
        else:q=rf'\text{{A temperature starts at {neg}^\circ C, drops by {b}^\circ C, then rises {c}^\circ C. Find the final temperature.}}';v=-a-b+c
        return result(q,v,'Represent increases and decreases by positive and negative changes.',['Write the signed calculation and apply integer rules.',mathjax(rf'{v}')],r'\text{Final} = \text{initial} + \text{signed changes}','Solve the word problem:')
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
